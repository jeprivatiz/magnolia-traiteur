'use strict';
/*
 * La cave de Magnolia (Jean-Luc, 2026-11-25) : la page /boissons reprend la carte de boissons d'un traiteur parisien
 * (softs, vins rouges, blancs, rosé ; prix HT passés en TTC puis + 10 %), avec notre champagne André Diligent en grand
 * à la place du leur, un whisky, un gin, un rhum et une vodka (prix constaté chez les traiteurs + 20 %), le tire-bouchon
 * et nos glaçons. Nos open bars, bar à cocktails, bar à shots, sangria et gobelet restent. Les anciens vins sont masqués.
 * La page s'ouvre sur des catégories avec une photo chacune (on touche une catégorie, on ne voit qu'elle).
 * Photos : vraies photos libres (Pexels), regardées une à une ; sources dans data/credits-photos-univers.md.
 */

const px = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200`;

/* catégories de la page, dans l'ordre : [clé, titre, photo de la vignette] */
const CAVE_SECTIONS = [
  ['champagne', 'Notre champagne', '/site/c/cave/andre-diligent-seau.webp'],
  ['eaux', 'Les eaux', px(31107362)],
  ['sodas', 'Sodas', px(35020136)],
  ['jus', 'Jus de fruits', px(8679601)],
  ['bieres', 'Bières', '/site/c/cave/biere-blonde-verre.webp'],
  ['vins-rouges', 'Vins rouges', px(29436323)],
  ['vins-blancs', 'Vins blancs', px(20848541)],
  ['vins-roses', 'Vin rosé', px(15006642)],
  ['alcools-forts', 'Alcools forts', px(40025139)],
  ['bars', 'Open bars & cocktails', px(5531479)],
  ['accessoires', 'Accessoires', px(8473124)],
];

/* prix TTC en centimes : HT + TVA (10 % softs, 20 % alcools et objets) + 10 %, arrondi aux 10 centimes du dessus */
const ttc = (ht, tva) => Math.ceil(Math.round(ht * (1 + tva / 100) * 1.1 * 1000) / 10 / 10) * 10;
/* alcools forts : prix d'une bouteille chez les traiteurs (TTC) + 20 % */
const plus20 = e => Math.round(e * 120);

const TIRE = 'Tire-bouchon non fourni : pensez à l’ajouter à votre sélection (rubrique Accessoires).';
const FRAIS = 'Livré à température ambiante avec le reste de votre commande.';

/* [section, slug, titre, prix TTC en centimes, TVA, extrait, description, photo, texte de la photo] */
const CAVE_PRODUITS = [
  ['eaux', 'eau-evian-50-cl', 'Eau Evian (50 cl)', ttc(2, 10), 10, 'Eau minérale plate en petite bouteille individuelle de 50 cl.', ['Eau minérale naturelle plate, bouteille individuelle de 50 cl : pratique pour un plateau-repas, une réunion ou un buffet.', FRAIS], px(8101056), 'Bouteille d’eau plate et verre sur une table'],
  ['eaux', 'eau-badoit-50-cl', 'Eau Badoit (50 cl)', ttc(2, 10), 10, 'Eau minérale gazeuse en petite bouteille individuelle de 50 cl.', ['Eau minérale naturellement gazeuse, fines bulles, bouteille individuelle de 50 cl.', FRAIS], px(18212879), 'Bouteille d’eau gazeuse et verre en terrasse'],
  ['eaux', 'eau-vittel-1-l', 'Eau Vittel (1 L)', ttc(3.5, 10), 10, 'Eau minérale plate, grande bouteille de 1 litre, à partager.', ['Eau minérale naturelle plate, bouteille de 1 litre, à poser sur les tables ou au buffet.', FRAIS], px(31107362), 'Bouteilles d’eau et verres sur une table de réunion'],
  ['eaux', 'perrier-fines-bulles-1-l', 'Perrier fines bulles (1 L)', ttc(3.5, 10), 10, 'Eau minérale gazeuse à fines bulles, bouteille de 1 litre.', ['Eau minérale gazeuse Perrier, version fines bulles, bouteille de 1 litre.', FRAIS], px(3023667), 'Bouteille verte d’eau gazeuse'],
  ['sodas', 'paris-cola-33-cl', 'Paris Cola (33 cl)', ttc(3.2, 10), 10, 'Le cola artisanal fabriqué à Paris, en bouteille de verre de 33 cl.', ['Cola artisanal fabriqué à Paris, en bouteille de verre individuelle de 33 cl.', FRAIS], px(4113667), 'Verre de cola avec glaçons'],
  ['sodas', 'paris-cola-zero-33-cl', 'Paris Cola Zéro (33 cl)', ttc(3.2, 10), 10, 'Le cola artisanal de Paris, sans sucres, en bouteille de verre de 33 cl.', ['La version sans sucres du cola artisanal fabriqué à Paris, bouteille de verre individuelle de 33 cl.', FRAIS], px(33469209), 'Verre de cola sans sucres sur glace'],
  ['sodas', 'parismonade-33-cl', 'Parismonade, limonade de Paris (33 cl)', ttc(3.2, 10), 10, 'Limonade artisanale fabriquée à Paris, bouteille de verre de 33 cl.', ['Limonade artisanale fabriquée à Paris, en bouteille de verre individuelle de 33 cl.', FRAIS], px(5836998), 'Limonade versée dans un verre'],
  ['sodas', 'parismonade-75-cl', 'Parismonade, limonade de Paris (75 cl)', ttc(6.6, 10), 10, 'Limonade artisanale fabriquée à Paris, grande bouteille de 75 cl à partager.', ['Limonade artisanale fabriquée à Paris, grande bouteille de verre de 75 cl à partager.', FRAIS], px(12900901), 'Deux bouteilles de limonade en terrasse'],
  ['sodas', 'paris-cola-75-cl', 'Paris Cola (75 cl)', ttc(6.6, 10), 10, 'Le cola artisanal fabriqué à Paris, grande bouteille de 75 cl à partager.', ['Cola artisanal fabriqué à Paris, grande bouteille de verre de 75 cl à partager.', FRAIS], px(8879626), 'Grand verre de cola avec glaçons'],
  ['jus', 'jus-d-orange-alain-milliat-1-l', 'Jus d’orange Alain Milliat (1 L)', ttc(7, 10), 10, 'Pur jus d’orange artisanal Alain Milliat, bouteille de 1 litre.', ['Pur jus d’orange artisanal de la maison Alain Milliat, bouteille de verre de 1 litre.', FRAIS], px(8679601), 'Bouteille de jus d’orange et oranges coupées'],
  ['jus', 'jus-de-pomme-alain-milliat-1-l', 'Jus de pomme Alain Milliat (1 L)', ttc(7, 10), 10, 'Pur jus de pomme artisanal Alain Milliat, bouteille de 1 litre.', ['Pur jus de pomme artisanal de la maison Alain Milliat, bouteille de verre de 1 litre.', FRAIS], px(36794069), 'Verre de jus de pomme et pommes vertes'],
  ['jus', 'jus-de-peche-alain-milliat-1-l', 'Jus de pêche Alain Milliat (1 L)', ttc(7, 10), 10, 'Jus de pêche artisanal Alain Milliat, bouteille de 1 litre.', ['Jus de pêche artisanal de la maison Alain Milliat, bouteille de verre de 1 litre.', FRAIS], px(10673227), 'Bouteille de jus de pêche et pêches'],
  ['jus', 'jomo-citronnade-gingembre-35-cl', 'JOMO citronnade glacée gingembre (35 cl)', ttc(3.9, 10), 10, 'Citronnade glacée au gingembre, bouteille individuelle de 35 cl.', ['Citronnade glacée au gingembre, rafraîchissante et peu sucrée, bouteille individuelle de 35 cl.', FRAIS], px(16411715), 'Citronnade glacée au citron et gingembre'],
  ['jus', 'jomo-the-vert-menthe-citron-35-cl', 'JOMO thé vert glacé menthe citron (35 cl)', ttc(3.9, 10), 10, 'Thé vert glacé à la menthe et au citron, bouteille individuelle de 35 cl.', ['Thé vert glacé à la menthe et au citron, bouteille individuelle de 35 cl.', FRAIS], px(25328043), 'Thé glacé au citron et à la menthe'],
  ['jus', 'jomo-the-blanc-peche-hibiscus-35-cl', 'JOMO thé blanc glacé pêche hibiscus (35 cl)', ttc(3.9, 10), 10, 'Thé blanc glacé à la pêche et à l’hibiscus, bouteille individuelle de 35 cl.', ['Thé blanc glacé à la pêche et à l’hibiscus, bouteille individuelle de 35 cl.', FRAIS], px(36305566), 'Thé glacé à l’hibiscus et citron vert'],
  ['vins-rouges', 'chateau-malijay-mistral-gourmand-rouge', 'Château Malijay « Mistral Gourmand », vin rouge', ttc(12, 20), 20, 'Vin rouge de la vallée du Rhône, bouteille de 75 cl.', ['Un rouge de la vallée du Rhône, gourmand et facile à boire, qui accompagne aussi bien un buffet qu’un repas servi.', 'Bouteille de 75 cl. ' + TIRE], px(33993981), 'Bouteille de vin rouge sur fond noir'],
  ['vins-rouges', 'jean-des-valanges-pinot-noir-rouge', 'Jean des Valanges Pinot noir, vin rouge', ttc(12, 20), 20, 'Pinot noir léger et fruité, bouteille de 75 cl.', ['Un pinot noir léger et fruité, parfait avec les viandes blanches, la charcuterie et les fromages.', 'Bouteille de 75 cl. ' + TIRE], px(9550790), 'Bouteille de vin rouge'],
  ['vins-rouges', 'instant-pinot-noir-2022-rouge', 'Instant Pinot noir 2022, vin rouge', ttc(24, 20), 20, 'Pinot noir 2022, une cuvée plus ambitieuse pour les belles tables. 75 cl.', ['Une cuvée de pinot noir plus ambitieuse, pour un dîner ou une belle réception.', 'Millésime 2022, bouteille de 75 cl. ' + TIRE], px(10226064), 'Bouteille de vin rouge posée sur une table'],
  ['vins-blancs', 'jean-des-valanges-chardonnay-blanc', 'Jean des Valanges Chardonnay, vin blanc', ttc(12, 20), 20, 'Chardonnay frais et rond, bouteille de 75 cl.', ['Un chardonnay frais et rond, idéal à l’apéritif, avec les poissons et les pièces cocktail.', 'Bouteille de 75 cl. ' + TIRE], px(8472736), 'Bouteilles de vin blanc et de vin rouge, verres et raisin'],
  ['vins-blancs', 'pierrick-harang-petit-balthazar-bio-blanc', 'Pierrick Harang « Petit Balthazar » bio, vin blanc', ttc(12, 20), 20, 'Vin blanc issu de l’agriculture biologique, bouteille de 75 cl.', ['Un vin blanc issu de l’agriculture biologique, vif et fruité.', 'Bouteille de 75 cl. ' + TIRE], px(5895443), 'Vin blanc versé dans des verres'],
  ['vins-blancs', 'maison-orcia-viognier-blanc', 'Maison Orcia Viognier, vin blanc', ttc(24, 20), 20, 'Viognier aromatique de la vallée du Rhône, bouteille de 75 cl.', ['Un viognier aromatique de la vallée du Rhône, aux notes de fruits blancs, pour une belle table.', 'Bouteille de 75 cl. ' + TIRE], px(39852931), 'Service d’un vin blanc'],
  ['vins-roses', 'batti-batti-2024-rose', 'Batti Batti 2024, vin rosé', ttc(12, 20), 20, 'Rosé frais et léger, millésime 2024, bouteille de 75 cl.', ['Un rosé frais et léger, parfait pour l’été, les cocktails et les buffets en extérieur.', 'Millésime 2024, bouteille de 75 cl. ' + TIRE], px(15006643), 'Bouteille de vin rosé et verre'],
  ['alcools-forts', 'whisky-jack-daniels-70-cl', 'Whisky Jack Daniel’s Old No. 7 (70 cl)', plus20(45), 20, 'Le whiskey du Tennessee le plus servi dans les bars, bouteille de 70 cl.', ['Le célèbre whiskey du Tennessee, à servir sec, sur glace ou en cocktail (Jack & Coke).', 'Bouteille de 70 cl. À consommer avec modération.'], px(27393241), 'Bouteille de whiskey Jack Daniel’s'],
  ['alcools-forts', 'gin-bombay-sapphire-70-cl', 'Gin Bombay Sapphire (70 cl)', plus20(48), 20, 'Le gin des gin-tonics, bouteille de 70 cl.', ['Un London dry gin aux dix plantes aromatiques, la référence pour vos gin-tonics.', 'Bouteille de 70 cl. À consommer avec modération.'], px(7851381), 'Bouteille de gin Bombay Sapphire et gin-tonic'],
  ['alcools-forts', 'rhum-havana-club-especial-70-cl', 'Rhum Havana Club Especial (70 cl)', plus20(38), 20, 'Rhum cubain ambré, parfait pour les mojitos et les cocktails. 70 cl.', ['Un rhum cubain ambré et doux, parfait pour les mojitos, le punch et les cocktails.', 'Bouteille de 70 cl. À consommer avec modération.'], px(19562093), 'Bouteille de rhum Havana Club'],
  ['alcools-forts', 'vodka-absolut-70-cl', 'Vodka Absolut (70 cl)', plus20(40), 20, 'La vodka suédoise des cocktails et des shots, bouteille de 70 cl.', ['La vodka suédoise la plus connue, pour les cocktails, les shots ou sur glace.', 'Bouteille de 70 cl. À consommer avec modération.'], px(17722186), 'Bouteille de vodka Absolut'],
  ['accessoires', 'tire-bouchon', 'Tire-bouchon', ttc(3.1, 20), 20, 'Pour ouvrir vos bouteilles de vin : nos vins sont livrés sans tire-bouchon.', ['Un tire-bouchon pour ouvrir vos bouteilles de vin le jour J : nos vins sont livrés sans tire-bouchon.', 'Il reste à vous.'], px(8296228), 'Tire-bouchon et bouchons de liège'],
];

/* nos fiches gardées, et leur catégorie */
const CAVE_GARDEES = {
  'champagne-andre-diligent': 'champagne',
  'nos-open-bars': 'bars', 'open-bar-vins-et-champagnes': 'bars', 'open-bar-alcools-forts-a-volonte-5-h': 'bars',
  'bar-a-cocktails-4-h-au-cocktail': 'bars', 'bar-a-shots-a-volonte-1-h-30': 'bars', 'sangria-maison-au-litre': 'bars',
  'livraison-de-glacons-sac-de-20-kg': 'accessoires', 'gobelet-reutilisable-a-biere-50-cl': 'accessoires',
};

/* notre champagne, présenté en grand en tête de page (texte de notre brochure) */
const CHAMPAGNE = {
  extrait: 'Notre champagne de récoltant, de la Côte des Bar. Une valeur sûre pour vos réceptions.',
  description: [
    'Notre champagne de récoltant, une valeur sûre pour vos réceptions.',
    'Au sud de la Champagne, sur la Côte des Bar, dix hectares de vignes donnent naissance à un champagne de récoltant-manipulant : une maison qui accompagne son produit de la vigne à la bouteille, avec un excellent rapport qualité-prix.',
    'Des vins patiemment élevés et assemblés, puis conservés au moins deux ans en cave avant de rejoindre votre table.',
    'Bouteille de 75 cl, livrée à température ambiante avec votre commande.',
  ],
  photos: [{ src: '/site/c/cave/andre-diligent-seau.webp', alt: 'Deux bouteilles de champagne André Diligent dans un seau à glace, devant des flûtes' }],
};

const INTRO_CAVE = ['Notre cave, livrée avec votre commande',
  'Notre champagne de récoltant André Diligent, des vins choisis pour vos buffets et vos repas, des eaux, des sodas, des jus de fruits et quelques alcools pour vos cocktails.\nChoisissez une catégorie, ajoutez vos bouteilles à votre sélection : elles arrivent avec le reste de votre commande, à température ambiante. Tous nos prix sont TTC.'];

/* prix donnés par Jean-Luc après coup (2026-11-25) : posés une fois, seulement si la fiche est encore « Sur devis » */
const PRIX_CAVE = { 'livraison-de-glacons-sac-de-20-kg': 4900 };
async function prixCave(store) {
  if (await store.get('_migr/prixCave1')) return;
  for (const [slug, prixCents] of Object.entries(PRIX_CAVE)) {
    const x = await store.get('produits/' + slug);
    if (x && x.prixCents == null) await store.set('produits/' + slug, { ...x, prixCents, prixTexte: null, unite: x.unite || 'sac', min: x.min || 1 });
  }
  await store.set('_migr/prixCave1', { at: new Date().toISOString() });
}

/* fiches ajoutées après coup (Jean-Luc, 2026-11-25) : rhum Trois-Rivières en tête des alcools forts (35 € puis 24,90 € TTC, photo de la bouteille fournie par Jean-Luc).
   Créées une fois, après la mise en place de la cave (sinon elles seraient masquées avec les anciennes boissons). */
const AJOUTS_CAVE = [
  { slug: 'rhum-trois-rivieres-blanc-50-70-cl', rangement: 'alcools-forts', ordre: 31, titre: 'Rhum blanc agricole Trois-Rivières 50° (70 cl)', prixCents: 2490, tva: 20,
    extrait: 'Le rhum blanc agricole de la Martinique, à 50°, pour le ti-punch, le planteur et les cocktails. 70 cl.',
    description: ['Rhum blanc agricole AOC Martinique de la distillerie Trois-Rivières, à 50°, distillé à partir de pur jus de canne à sucre.', 'Le rhum du ti-punch, du planteur et des cocktails antillais.', 'Bouteille de 70 cl. À consommer avec modération.'],
    photo: ['/site/c/cave/rhum-trois-rivieres-blanc-50.webp', 'Bouteille de rhum blanc agricole Trois-Rivières 50°'] },
];
async function ajoutsCave(store) {
  if (await store.get('_migr/caveAjouts1')) return 0;
  let n = 0;
  for (const x of AJOUTS_CAVE) {
    if (await store.get('produits/' + x.slug)) continue;
    await store.set('produits/' + x.slug, {
      id: x.slug, slug: x.slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: x.rangement, titre: x.titre, prixCents: x.prixCents, coutCents: null, prixTexte: null,
      unite: 'bouteille', min: 1, minimumTexte: null, extrait: x.extrait, description: x.description, sections: [], details: [],
      photos: [{ src: x.photo[0], alt: x.photo[1] }], video: null, groupes: [], variantes: [], regles: {}, ordre: x.ordre, statut: 'visible', maison: false, tva: x.tva,
      allergenes: [], aCompleter: false, createdAt: new Date().toISOString(),
    });
    n++;
  }
  await store.set('_migr/caveAjouts1', { at: new Date().toISOString(), crees: n });
  return n;
}

/* Open bar vins et champagnes (Jean-Luc, 2026-11-25, texte de son ancien site) : aucun prix de barman ni de verre sur la fiche ;
   des vignettes mènent à la fiche Barman (nombre de barmans et d'heures) et à la fiche Verres en verre.
   Fiche Barman : forfait de son ancien site, 229 € HT pour un barman, lu comme 4 heures minimum → 57,25 € HT = 68,70 € TTC de l'heure (TVA 20 %). */
/* Tarif barman (Jean-Luc, 2026-11-25) : 270 € TTC par barman pour les 4 premières heures, puis 39 € TTC l'heure supplémentaire par barman.
   La quantité = le nombre de barmans (1 à 5) ; la durée se choisit dans la liste (4 h incluses, + 39 € par heure en plus).
   Total = barmans × (270 + 39 × heures supplémentaires). */
const BARMAN_FORFAIT = 27000, BARMAN_HEURE_SUP = 3900;
/* choix des heures supplémentaires (Jean-Luc, 2026-11-25) : 4 h comprises, puis 39 € TTC par heure en plus et par barman */
const BARMAN_HEURES = { id: 'duree', titre: 'Heures supplémentaires', radio: true, max: 1, exact: true,
  aide: 'Le forfait comprend 4 heures de service. Choisissez ici les heures en plus : 39 € TTC l’heure, par barman.',
  options: [4, 5, 6, 7, 8, 9, 10, 11, 12].map(h => { const n = h - 4, s = n > 1 ? 's' : ''; return { id: h + 'h',
    label: n === 0 ? 'Aucune · 4 heures (forfait)' : `${n} heure${s} supplémentaire${s} · ${h} heures au total (+${n * 39} €)`, supCents: n * BARMAN_HEURE_SUP }; }) };
const BARMAN_PRIX = {
  prixCents: BARMAN_FORFAIT, unite: 'barman', min: 1, minimumTexte: null,
  description: ['Nos barmans tiennent votre bar pendant toute la durée de l’événement : ils servent vos invités, ouvrent les bouteilles, gardent le bar propre et rangé.',
    '270 € TTC par barman pour 4 heures de service, puis 39 € TTC par heure supplémentaire. Comptez un barman pour 30 à 40 invités, jusqu’à 5 barmans : indiquez le nombre de barmans, puis la durée.'],
  groupes: [BARMAN_HEURES],
  regles: {},
};
const BARMAN = {
  id: 'barman', slug: 'barman', rubrique: 'personnel', autresRubriques: ['boissons'], sous: '', autresSous: [], rangement: 'bars', titre: 'Barman',
  coutCents: null, prixTexte: null,
  extrait: 'Un barman pour servir vos invités au bar : open bar, cocktails, champagne. Un barman pour 30 à 40 invités environ.',
  sections: [], details: [], photos: [{ src: px(5531479), alt: 'Barman qui sert un cocktail au bar' }], video: null,
  variantes: [], ordre: 5, statut: 'visible', maison: true, tva: 20, allergenes: [], aCompleter: false, ...BARMAN_PRIX,
};
/* remet le choix des heures supplémentaires sur la fiche en ligne, sans toucher aux textes tapés dans le back-office */
async function barmanHeuresSup(store) {
  if (await store.get('_migr/barmanHeuresSup1')) return;
  const x = await store.get('produits/barman');
  if (x) await store.set('produits/barman', { ...x, prixCents: BARMAN_FORFAIT, unite: 'barman', min: 1, groupes: [BARMAN_HEURES, ...(x.groupes || []).filter(g => g.id !== 'duree')] });
  await store.set('_migr/barmanHeuresSup1', { at: new Date().toISOString() });
}
async function barmanPrix(store) {
  if (await store.get('_migr/barmanPrix2')) return;
  const x = await store.get('produits/barman');
  if (x) await store.set('produits/barman', { ...x, ...BARMAN_PRIX });
  await store.set('_migr/barmanPrix2', { at: new Date().toISOString() });
}
const OPEN_BAR_VC = {
  prixAffiche: 'Selon consommation',
  extrait: 'Un open bar vins et champagnes pour toute la durée de votre événement : vous ne payez que les bouteilles consommées.',
  description: [
    'Mise en place d’un open bar vins et champagnes pour toute la durée de votre événement.',
    'L’avantage de cette formule : vous ne payez que les bouteilles que vous aurez consommées, après un minimum de consommation demandé.',
    'Les bouteilles sont comptées avant le début de votre événement et un inventaire est fait à la fin, tout cela en votre présence.',
  ],
  sections: [{ titre: 'Nous vous installons un stand avec', note: null, apres: null, paragraphes: [], items: [
    'Un ou plusieurs barmans pour servir vos invités (1 pour 30 à 40 personnes environ, selon l’événement)',
    'Un espace bar avec son nappage',
    'Des vasques à champagne',
    'Des glaçons et un bac isotherme pour refroidir les bouteilles',
    'Des verres éco-responsables (vrais verres en option)'] }],
  details: ['Personnel Magnolia obligatoire ; chèque de caution ; seuls les vins et champagnes Magnolia sont servis.'],
  liees: [
    { slug: 'barman', titre: 'Vos barmans', texte: 'Validez le nombre de barmans et d’heures sur la fiche Barman (1 barman pour 30 à 40 invités).' },
    { slug: 'verres-en-verre-vin-coupes-a-champagne', titre: 'Vrais verres en option', texte: 'Pour servir dans de vrais verres, ajoutez-les à votre demande depuis la fiche Verres.' },
  ],
};
/* le texte sous la photo (écrit par l'IA d'après l'ancienne fiche) disait « sans minimum de consommation » : remplacé une fois */
const OPEN_BAR_SOUS_PHOTO = ['Offrez à vos invités les vins et champagnes de la cave Magnolia, servis par nos barmans pendant toute la durée de votre événement.',
  'Les bouteilles sont comptées avant et après l’événement, en votre présence : vous ne payez que celles qui ont été consommées, après un minimum de consommation. Une formule simple et transparente pour vos mariages, réceptions et soirées.'];
async function openBarSousPhoto(store) {
  if (await store.get('_migr/openBarVC2')) return;
  const x = await store.get('produits/open-bar-vins-et-champagnes');
  if (x && (!(x.sousPhoto || []).length || x.sousPhotoAuto || /sans minimum/i.test((x.sousPhoto || []).join(' ')))) await store.set('produits/open-bar-vins-et-champagnes', { ...x, sousPhoto: OPEN_BAR_SOUS_PHOTO, sousPhotoAuto: false });
  await store.set('_migr/openBarVC2', { at: new Date().toISOString() });
}
async function openBarCave(store) {
  await openBarSousPhoto(store);
  if (await store.get('_migr/openBarVC1')) return;
  if (!(await store.get('produits/barman'))) await store.set('produits/barman', { ...BARMAN, createdAt: new Date().toISOString() });
  const x = await store.get('produits/open-bar-vins-et-champagnes');
  if (x) await store.set('produits/open-bar-vins-et-champagnes', { ...x, ...OPEN_BAR_VC });
  await store.set('_migr/openBarVC1', { at: new Date().toISOString() });
}

/* Sodas (Jean-Luc, 2026-11-25) : plus de Paris Cola ni de Parismonade ; Coca-Cola et Coca-Cola Zéro en bouteille de 1,5 L.
   Prix : environ 4,50 € HT chez les traiteurs → TTC (10 %) + 10 % = 5,50 €. */
const SODAS_RETIRES = ['paris-cola-33-cl', 'paris-cola-zero-33-cl', 'parismonade-33-cl', 'parismonade-75-cl', 'paris-cola-75-cl'];
const SODAS_COCA = [
  { slug: 'coca-cola-1-5-l', titre: 'Coca-Cola (1,5 L)', ordre: 14, photo: ['/site/c/cave/coca-cola-1-5-l.webp', 'Bouteille de Coca-Cola 1,5 L'],
    extrait: 'Coca-Cola original, grande bouteille de 1,5 litre à partager.', description: ['Coca-Cola original, grande bouteille de 1,5 litre à partager.', FRAIS] },
  { slug: 'coca-cola-zero-1-5-l', titre: 'Coca-Cola Zéro (1,5 L)', ordre: 14.5, photo: ['/site/c/cave/coca-cola-zero-1-5-l.webp', 'Bouteille de Coca-Cola Zéro 1,5 L'],
    extrait: 'Coca-Cola Zéro sucre, grande bouteille de 1,5 litre à partager.', description: ['Coca-Cola Zéro sucre, grande bouteille de 1,5 litre à partager.', FRAIS] },
];
async function sodasCave(store) {
  if (await store.get('_migr/caveSodas1')) return;
  for (const slug of SODAS_RETIRES) {
    const x = await store.get('produits/' + slug);
    if (x && x.statut !== 'masque') await store.set('produits/' + slug, { ...x, statut: 'masque', masqueCave: true });
  }
  for (const x of SODAS_COCA) {
    if (await store.get('produits/' + x.slug)) continue;
    await store.set('produits/' + x.slug, {
      id: x.slug, slug: x.slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'sodas', titre: x.titre, prixCents: ttc(4.5, 10), coutCents: null, prixTexte: null,
      unite: 'bouteille', min: 1, minimumTexte: null, extrait: x.extrait, description: x.description, sections: [], details: [],
      photos: [{ src: x.photo[0], alt: x.photo[1] }], video: null, groupes: [], variantes: [], regles: {}, ordre: x.ordre, statut: 'visible', maison: false, tva: 10,
      allergenes: [], aCompleter: false, createdAt: new Date().toISOString(),
    });
  }
  await store.set('_migr/caveSodas1', { at: new Date().toISOString() });
}

/* Vins ajoutés par Jean-Luc (2026-11-25), à ses prix TTC (pas de majoration) :
   Château La Gordonne « Vérité du Terroir » (ancienne fiche remise en ligne) et Bordeaux rosé Manoir de la Valette. */
async function vinsCave(store) {
  if (await store.get('_migr/caveVins1')) return;
  const now = new Date().toISOString();
  const g = await store.get('produits/chateau-la-gordonne-verite-du-terroir');
  const gordonne = {
    rangement: 'vins-rouges', titre: 'Château La Gordonne « Vérité du Terroir », vin rouge', prixCents: 1790, prixTexte: null, unite: 'bouteille', min: 1,
    extrait: 'Vin rouge de Provence du Château La Gordonne, cuvée Vérité du Terroir, bouteille de 75 cl.',
    description: ['Un rouge de Provence du Château La Gordonne, cuvée Vérité du Terroir, fruité et généreux, pour vos repas et vos buffets.', 'Bouteille de 75 cl. ' + TIRE],
    statut: 'visible', masqueCave: false, ordre: 26.5, tva: 20,
  };
  if (g) await store.set('produits/chateau-la-gordonne-verite-du-terroir', { ...g, ...gordonne, photos: (g.photos || []).length ? g.photos : [{ src: px(8473211), alt: 'Bouteille et verre de vin rouge, grappe de raisin' }] });
  else await store.set('produits/chateau-la-gordonne-verite-du-terroir', { id: 'chateau-la-gordonne-verite-du-terroir', slug: 'chateau-la-gordonne-verite-du-terroir', rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], coutCents: null, minimumTexte: null, sections: [], details: [], photos: [{ src: px(8473211), alt: 'Bouteille et verre de vin rouge, grappe de raisin' }], video: null, groupes: [], variantes: [], regles: {}, maison: false, allergenes: ['Sulfites'], aCompleter: false, createdAt: now, ...gordonne });
  if (!(await store.get('produits/bordeaux-rose-manoir-de-la-valette'))) await store.set('produits/bordeaux-rose-manoir-de-la-valette', {
    id: 'bordeaux-rose-manoir-de-la-valette', slug: 'bordeaux-rose-manoir-de-la-valette', rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'vins-roses',
    titre: 'Bordeaux rosé Manoir de la Valette AOP', prixCents: 1650, coutCents: null, prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null,
    extrait: 'Bordeaux rosé AOP du Manoir de la Valette, frais et fruité, bouteille de 75 cl.',
    description: ['Un Bordeaux rosé AOP du Manoir de la Valette, frais et fruité, pour l’apéritif, les buffets et les repas d’été.', 'Bouteille de 75 cl. ' + TIRE],
    sections: [], details: [], photos: [{ src: 'https://images.pexels.com/photos/4906328/pexels-photo-4906328.jpeg?auto=compress&cs=tinysrgb&w=1200', alt: 'Verre de vin rosé' }],
    video: null, groupes: [], variantes: [], regles: {}, ordre: 32.5, statut: 'visible', maison: false, tva: 20, allergenes: ['Sulfites'], aCompleter: false, createdAt: now,
  });
  await store.set('_migr/caveVins1', { at: now });
}

/* Eaux (Jean-Luc, 2026-11-25) : l'eau plate devient la Cristaline 1,5 L à 2,50 € TTC l'unité ; le Perrier est remplacé
   par l'eau pétillante 1,5 L que Magnolia propose déjà (ancien site, page « Nos boissons sans alcool »), au même prix. */
const EAUX_RETIREES = ['eau-evian-50-cl', 'eau-vittel-1-l', 'perrier-fines-bulles-1-l'];
const EAUX_NOUVELLES = [
  { slug: 'eau-plate-cristaline-1-5-l', titre: 'Eau plate Cristaline (1,5 L)', ordre: 10, photo: ['/site/c/cave/cristaline-plate-1-5-l.webp', 'Bouteille d’eau plate Cristaline 1,5 L'],
    extrait: 'Eau de source plate Cristaline, bouteille de 1,5 litre, vendue à l’unité.', description: ['Eau de source plate Cristaline, bouteille de 1,5 litre, vendue à l’unité.', FRAIS] },
  { slug: 'eau-petillante-1-5-l', titre: 'Eau gazeuse Cristaline (1,5 L)', ordre: 10.5, prix: 220, photo: ['/site/c/cave/cristaline-gazeifiee-1-5-l.webp', 'Bouteille de Cristaline gazéifiée 1,5 L'],
    extrait: 'Eau de source gazéifiée Cristaline, bouteille de 1,5 litre, vendue à l’unité.', description: ['Eau de source gazéifiée Cristaline, bouteille de 1,5 litre, vendue à l’unité.', FRAIS] },
];
async function eauxCave(store) {
  if (await store.get('_migr/caveEaux1')) return;
  for (const slug of EAUX_RETIREES) {
    const x = await store.get('produits/' + slug);
    if (x && x.statut !== 'masque') await store.set('produits/' + slug, { ...x, statut: 'masque', masqueCave: true });
  }
  for (const x of EAUX_NOUVELLES) {
    if (await store.get('produits/' + x.slug)) continue;
    await store.set('produits/' + x.slug, {
      id: x.slug, slug: x.slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'eaux', titre: x.titre, prixCents: x.prix || 250, coutCents: null, prixTexte: null,
      unite: 'bouteille', min: 1, minimumTexte: null, extrait: x.extrait, description: x.description, sections: [], details: [],
      photos: [{ src: x.photo[0], alt: x.photo[1] }], video: null, groupes: [], variantes: [], regles: {}, ordre: x.ordre, statut: 'visible', maison: false, tva: 10,
      allergenes: [], aCompleter: false, createdAt: new Date().toISOString(),
    });
  }
  await store.set('_migr/caveEaux1', { at: new Date().toISOString() });
}

/* Photos des Coca-Cola 1,5 L fournies par Jean-Luc (2026-11-25) : posées une fois sur les deux fiches */
async function cocaPhotos(store) {
  if (await store.get('_migr/caveCocaPhotos1')) return;
  for (const x of SODAS_COCA) {
    const d = await store.get('produits/' + x.slug);
    if (d) await store.set('produits/' + x.slug, { ...d, photos: [{ src: x.photo[0], alt: x.photo[1] }] });
  }
  await store.set('_migr/caveCocaPhotos1', { at: new Date().toISOString() });
}

/* Eau gazeuse (Jean-Luc, 2026-11-25) : Cristaline gazéifiée 1,5 L à 2,20 € TTC, avec sa photo */
async function cristalineGaz(store) {
  if (await store.get('_migr/caveCristalineGaz1')) return;
  const x = EAUX_NOUVELLES[1], d = await store.get('produits/' + x.slug);
  if (d) await store.set('produits/' + x.slug, { ...d, titre: x.titre, prixCents: x.prix, extrait: x.extrait, description: x.description, photos: [{ src: x.photo[0], alt: x.photo[1] }] });
  await store.set('_migr/caveCristalineGaz1', { at: new Date().toISOString() });
}

/* Photo de la Cristaline plate fournie par Jean-Luc (2026-11-25), cadrée sur l'étiquette ; la gazeuse recadrée de même */
async function cristalinePlate(store) {
  if (await store.get('_migr/caveCristalinePlate1')) return;
  for (const x of EAUX_NOUVELLES) {
    const d = await store.get('produits/' + x.slug);
    if (d) await store.set('produits/' + x.slug, { ...d, photos: [{ src: x.photo[0] + '?v=2', alt: x.photo[1] }] });
  }
  await store.set('_migr/caveCristalinePlate1', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-25) : plus de Badoit ni de Perrier ; catégories Sodas et Jus de fruits ; bandeau de la cave = vidéo sombre où l'on sert du champagne dans des flûtes
   (montage de 2 vidéos Pexels, sources dans data/credits-photos-univers.md) */
async function caveBandeauBadoit(store) {
  if (await store.get('_migr/caveBandeau1')) return;
  for (const slug of ['eau-badoit-50-cl', 'perrier-fines-bulles-1-l']) {
    const x = await store.get('produits/' + slug);
    if (x && x.statut !== 'masque') await store.set('produits/' + slug, { ...x, statut: 'masque', masqueCave: true });
  }
  /* « Sodas » (sans limonades, vignette Coca-Cola) ; « Jus de fruits » seuls : thés glacés et citronnade JOMO retirés */
  for (const slug of ['jomo-citronnade-gingembre-35-cl', 'jomo-the-vert-menthe-citron-35-cl', 'jomo-the-blanc-peche-hibiscus-35-cl']) {
    const x = await store.get('produits/' + slug);
    if (x && x.statut !== 'masque') await store.set('produits/' + slug, { ...x, statut: 'masque', masqueCave: true });
  }
  const rh = AJOUTS_CAVE[0], d = await store.get('produits/' + rh.slug);
  if (d) await store.set('produits/' + rh.slug, { ...d, prixCents: rh.prixCents, photos: [{ src: rh.photo[0], alt: rh.photo[1] }] });
  /* boissons livrées à température ambiante, jamais « fraîches » (Jean-Luc, 2026-11-25) */
  const amb = t => typeof t !== 'string' ? t : t.replace('Livré frais avec le reste de votre commande.', FRAIS).replace('livrée fraîche avec votre commande', 'livrée à température ambiante avec votre commande');
  for (const { id, data: x } of await store.list('produits')) {
    if (!x || x.rubrique !== 'boissons') continue;
    const description = (x.description || []).map(amb), sousPhoto = (x.sousPhoto || []).map(amb);
    if (JSON.stringify(description) !== JSON.stringify(x.description || []) || JSON.stringify(sousPhoto) !== JSON.stringify(x.sousPhoto || []))
      await store.set('produits/' + id, { ...x, description, ...(x.sousPhoto ? { sousPhoto } : {}) });
  }
  const rb = await store.get('rubriques/boissons');
  const sec = k => CAVE_SECTIONS.find(x => x[0] === k);
  if (rb) await store.set('rubriques/boissons', { ...rb, ...(/softs artisanaux|arrivent fraîches/.test(rb.introTexte || '') ? { introTexte: INTRO_CAVE[1] } : {}), bandeauVideo: '/site/v/bandeaux/cave-champagne.mp4', bandeauPoster: '/site/v/bandeaux/cave-champagne.jpg',
    titresSections: { ...(rb.titresSections || {}), sodas: sec('sodas')[1], jus: sec('jus')[1] },
    photosSections: { ...(rb.photosSections || {}), sodas: sec('sodas')[2], jus: sec('jus')[2] } });
  await store.set('_migr/caveBandeau1', { at: new Date().toISOString() });
}

/* Fiche Barman, texte sous la photo (Jean-Luc, 2026-11-25) : « …pour 30 à 40 invités. À vous de faire le calcul. » */
async function barmanSousPhoto(store) {
  if (await store.get('_migr/barmanSousPhoto1')) return;
  const x = await store.get('produits/barman');
  if (x) {
    const fin = t => String(t).replace(/(30 à 40 invités)\s*,?\s*jusqu.à 5 barmans\s*,?\s*pour 4 heures minimum\s*\.?/i, '$1. À vous de faire le calcul.');
    const sousPhoto = (x.sousPhoto || []).map(fin);
    if (sousPhoto.join('') !== (x.sousPhoto || []).join('')) await store.set('produits/barman', { ...x, sousPhoto, sousPhotoAuto: false });
  }
  await store.set('_migr/barmanSousPhoto1', { at: new Date().toISOString() });
}

/* Alcools forts (Jean-Luc, 2026-11-25) : bouteilles sur fond clair ; gin Bombay Sapphire à 37,90 € avec sa photo ; Havana Club retiré.
   Vignette « Les eaux » : ses deux Cristaline (plate et gazeuse) côte à côte. */
const PHOTOS_ALCOOLS = {
  'gin-bombay-sapphire-70-cl': ['/site/c/cave/gin-bombay-sapphire.webp', 'Bouteille de gin Bombay Sapphire'],
  'vodka-absolut-70-cl': ['/site/c/cave/vodka-absolut.webp', 'Bouteille de vodka Absolut'],
  'whisky-jack-daniels-70-cl': ['/site/c/cave/whisky-jack-daniels.webp', 'Bouteille de whiskey Jack Daniel’s Old No. 7'],
};
async function alcoolsBlanc(store) {
  if (await store.get('_migr/caveAlcools1')) return;
  for (const [slug, [src, alt]] of Object.entries(PHOTOS_ALCOOLS)) {
    const x = await store.get('produits/' + slug);
    if (x) await store.set('produits/' + slug, { ...x, photos: [{ src, alt }], ...(slug.startsWith('gin-') ? { prixCents: 3790 } : {}) });
  }
  const h = await store.get('produits/rhum-havana-club-especial-70-cl');
  if (h && h.statut !== 'masque') await store.set('produits/rhum-havana-club-especial-70-cl', { ...h, statut: 'masque', masqueCave: true });
  const rb = await store.get('rubriques/boissons');
  if (rb) await store.set('rubriques/boissons', { ...rb, photosSections: { ...(rb.photosSections || {}), eaux: '/site/c/cave/vignette-eaux-cristaline.webp' } });
  await store.set('_migr/caveAlcools1', { at: new Date().toISOString() });
}

/* 4 vins rouges ajoutés par Jean-Luc (2026-11-25), à ses prix TTC. Photos d'ambiance libres en attendant ses photos de bouteilles
   (les photos des sites marchands ne sont pas reprises : droits). Noms dictés : « Terre d'Église Erémi » et « Armand d'Artois » à confirmer. */
const VINS_ROUGES_2 = [
  ['vin-rouge-terre-d-eglise-eremi', 'Terre d’Église « Erémi », vin rouge', 1550, 27.1, 'Vin rouge Terre d’Église, cuvée Erémi, bouteille de 75 cl.', px(9550790), 'Verre de vin rouge'],
  ['armand-d-artois-cotes-du-rhone-rouge', 'Armand d’Artois Côtes-du-Rhône, vin rouge', 1650, 27.2, 'Côtes-du-Rhône rouge Armand d’Artois, bouteille de 75 cl.', px(33993981), 'Bouteille de vin rouge'],
  ['jean-degaves-bordeaux-aop-rouge', 'Jean Degaves Bordeaux AOP, vin rouge', 1550, 27.3, 'Bordeaux rouge AOP Jean Degaves, bouteille de 75 cl.', px(10226064), 'Bouteille de vin rouge sur une table'],
  ['nuiton-beaunoy-hautes-cotes-de-beaune-grande-cuvee-rouge', 'Nuiton-Beaunoy Bourgogne Hautes-Côtes de Beaune « Grande Cuvée », vin rouge', 2400, 27.4, 'Bourgogne Hautes-Côtes de Beaune Grande Cuvée de la cave Nuiton-Beaunoy, bouteille de 75 cl.', px(8473211), 'Bouteille et verre de vin rouge, grappe de raisin'],
];
async function vinsRouges2(store) {
  if (await store.get('_migr/caveVins2')) return;
  const now = new Date().toISOString();
  for (const [slug, titre, prixCents, ordre, extrait, src, alt] of VINS_ROUGES_2) {
    if (await store.get('produits/' + slug)) continue;
    await store.set('produits/' + slug, {
      id: slug, slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'vins-rouges', titre, prixCents, coutCents: null, prixTexte: null,
      unite: 'bouteille', min: 1, minimumTexte: null, extrait, description: [extrait, TIRE], sections: [], details: [], photos: [{ src, alt }], video: null,
      groupes: [], variantes: [], regles: {}, ordre, statut: 'visible', maison: false, tva: 20, allergenes: ['Sulfites'], aCompleter: false, createdAt: now,
    });
  }
  await store.set('_migr/caveVins2', { at: now });
}

/* Bar à cocktails, tarif au cocktail (Jean-Luc, 2026-11-25) : minimum 30 cocktails (la fiche s'ouvre sur 30) */
async function barCocktailsMin(store) {
  if (await store.get('_migr/barCocktailsMin1')) return;
  for (const { id, data: x } of await store.list('produits')) {
    if (!x || !(id === 'bar-a-cocktails-4-h-au-cocktail' || (/bar à cocktails?/i.test(x.titre || '') && /cocktail/i.test(x.unite || '')))) continue;
    await store.set('produits/' + id, { ...x, min: 30 });
  }
  await store.set('_migr/barCocktailsMin1', { at: new Date().toISOString() });
}

/* Bar à cocktails (Jean-Luc, 2026-11-25) : vidéo d'un barman qui prépare un cocktail à la place de la photo (Pexels 11268027),
   et phrase ajoutée à la fin du texte sous la photo. */
const BAR_COCKTAILS_FIN = 'Tous les alcools, glaçons et ingrédients permettant la préparation des cocktails sont inclus dans le prix. Il vous suffit d’ajouter, si vous le désirez, le stand pour bar à cocktails et le barman si vous en avez besoin.';
async function barCocktailsVideo(store) {
  if (await store.get('_migr/barCocktailsVideo1')) return;
  const x = await store.get('produits/bar-a-cocktails-4-h-au-cocktail');
  if (x) {
    const sp = (x.sousPhoto || []).filter(t => !t.includes('sont inclus dans le prix'));
    await store.set('produits/bar-a-cocktails-4-h-au-cocktail', { ...x, photos: [],
      video: { src: '/site/v/produits/bar-a-cocktails.mp4', poster: '/site/v/produits/bar-a-cocktails.jpg' },
      sousPhoto: [...sp, BAR_COCKTAILS_FIN], sousPhotoAuto: false });
  }
  await store.set('_migr/barCocktailsVideo1', { at: new Date().toISOString() });
}

/* Bar à cocktails (Jean-Luc, 2026-11-25) : les textes commencent par « Notre barman prépare devant vos invités… » ;
   les 4 heures ne sont citées que comme durée globale (stand, service, rangement), le service lui-même dure 2 h 30 à 3 h. */
function texteBarCocktails(t) {
  return String(t)
    .replace(/^\s*Pendant 4 ?h(?:eures)?\s*,\s*un barman prépare devant (?:vos|les) invités/i, 'Notre barman prépare devant vos invités')
    .replace(/^\s*Un barman prépare devant (?:vos|les) invités/i, 'Notre barman prépare devant vos invités')
    .replace(/\s*,\s*pendant 4 ?h(?:eures)?(?=[.,])/i, '');
}
async function barCocktailsTexte(store) {
  if (await store.get('_migr/barCocktailsTexte1')) return;
  const x = await store.get('produits/bar-a-cocktails-4-h-au-cocktail');
  if (x) await store.set('produits/bar-a-cocktails-4-h-au-cocktail', { ...x,
    extrait: x.extrait ? texteBarCocktails(x.extrait) : x.extrait,
    description: (x.description || []).map(texteBarCocktails), sousPhoto: (x.sousPhoto || []).map(texteBarCocktails) });
  await store.set('_migr/barCocktailsTexte1', { at: new Date().toISOString() });
}

/* Un enregistrement du back-office fait depuis une page ouverte avant la mise en ligne a remis l'ancienne photo, le minimum à 1
   et l'ancien texte sous la photo : on repose une fois la vidéo, le minimum de 30 et la phrase finale (le reste de la fiche est gardé). */
async function barCocktailsRetablir(store) {
  if (await store.get('_migr/barCocktailsRetablir2')) return;
  const x = await store.get('produits/bar-a-cocktails-4-h-au-cocktail');
  if (x) {
    const sp = (x.sousPhoto || []).map(texteBarCocktails).filter(t => !t.includes('sont inclus dans le prix'));
    await store.set('produits/bar-a-cocktails-4-h-au-cocktail', { ...x, min: 30, photos: [],
      video: { src: '/site/v/produits/bar-a-cocktails.mp4', poster: '/site/v/produits/bar-a-cocktails.jpg' },
      extrait: x.extrait ? texteBarCocktails(x.extrait) : x.extrait, description: (x.description || []).map(texteBarCocktails),
      sousPhoto: [...sp, BAR_COCKTAILS_FIN], sousPhotoAuto: false });
  }
  await store.set('_migr/barCocktailsRetablir2', { at: new Date().toISOString() });
}

/* Bordeaux rosé Manoir de la Valette (Jean-Luc, 2026-11-25) : 16,68 € TTC et petit descriptif du vin */
const VALETTE = {
  prixCents: 1668,
  extrait: 'Bordeaux rosé AOP du Manoir de la Valette : un rosé frais et fruité, bouteille de 75 cl.',
  description: [
    'Un Bordeaux rosé AOP du Manoir de la Valette, à la robe rose pâle et lumineuse.',
    'Au nez, des notes gourmandes de petits fruits rouges, fraise et framboise. En bouche, il est frais, souple et fruité, avec une finale nette et désaltérante.',
    'Il accompagne l’apéritif, les buffets, les salades composées, les grillades et toute la cuisine d’été. À servir bien frais, entre 8 et 10 °C.',
    'Bouteille de 75 cl. ' + TIRE,
  ],
};
async function valettePrix(store) {
  if (await store.get('_migr/caveValette2')) return;
  const x = await store.get('produits/bordeaux-rose-manoir-de-la-valette');
  if (x) await store.set('produits/bordeaux-rose-manoir-de-la-valette', { ...x, ...VALETTE, statut: 'visible' });
  await store.set('_migr/caveValette2', { at: new Date().toISOString() });
}

/* Château Minuty Prestige rosé (Jean-Luc, 2026-11-25) : vente 35,90 € TTC, achat 12,90 € HT ; descriptif reformulé d'après la présentation du domaine */
async function minutyCave(store) {
  if (await store.get('_migr/caveMinuty1')) return;
  if (!(await store.get('produits/chateau-minuty-prestige-rose'))) await store.set('produits/chateau-minuty-prestige-rose', {
    id: 'chateau-minuty-prestige-rose', slug: 'chateau-minuty-prestige-rose', rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'vins-roses',
    titre: 'Château Minuty « Prestige » rosé, Côtes de Provence AOP', prixCents: 3590, coutCents: Math.round(1290 * 1.2) /* 12,90 € HT */, prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null,
    extrait: 'Le grand rosé de Provence du Château Minuty, sur la presqu’île de Saint-Tropez. Bouteille de 75 cl.',
    description: [
      'Château Minuty est un domaine familial de la presqu’île de Saint-Tropez, devenu l’une des grandes références du rosé de Provence. La cuvée Prestige assemble surtout grenache et cinsault, cueillis à la fraîcheur du matin.',
      'Sa robe est rose très pâle, aux reflets pétale de rose. Le nez est fin et frais, sur les agrumes, la pêche blanche et les petits fruits rouges. La bouche est ample et élégante, avec une belle fraîcheur et une finale saline.',
      'Il est parfait à l’apéritif, avec les poissons grillés, les crustacés, la cuisine méditerranéenne et les buffets d’été. À servir bien frais, entre 8 et 10 °C.',
      'Bouteille de 75 cl. ' + TIRE,
    ],
    sections: [], details: [], photos: [{ src: px(15006642), alt: 'Verre et bouteille de vin rosé' }], video: null, groupes: [], variantes: [], regles: {},
    ordre: 32.6, statut: 'visible', maison: false, tva: 20, allergenes: ['Sulfites'], aCompleter: false, createdAt: new Date().toISOString(),
  });
  await store.set('_migr/caveMinuty1', { at: new Date().toISOString() });
}

/* Rosés ajoutés par Jean-Luc (2026-11-25) : prix de vente TTC ; prix d'achat donné HT, gardé en TTC dans coutCents comme partout */
function nouveauRose(slug, titre, prixCents, coutCents, extrait, description, photo, alt, ordre) {
  return {
    id: slug, slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'vins-roses',
    titre, prixCents, coutCents, prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null, extrait,
    description: [...description, 'Bouteille de 75 cl. ' + TIRE],
    sections: [], details: [], photos: [{ src: px(photo), alt }], video: null, groupes: [], variantes: [], regles: {},
    ordre, statut: 'visible', maison: false, tva: 20, allergenes: ['Sulfites'], aCompleter: false, createdAt: new Date().toISOString(),
  };
}
const ROSES_2 = [
  nouveauRose('marrenon-luberon-classique-rose', 'Marrenon « Classique » rosé, Luberon AOP', 1908, Math.round(549 * 1.2) /* 5,49 € HT */,
    'Un rosé du Luberon frais et fruité, signé Marrenon. Bouteille de 75 cl.',
    ['Marrenon réunit les vignerons du Luberon, entre Provence et vallée du Rhône. La cuvée Classique assemble grenache, cinsault et syrah, nés sur des coteaux ensoleillés et rafraîchis par l’altitude.',
     'Sa robe est rose pâle et brillante. Le nez s’ouvre sur les petits fruits rouges, la groseille et une touche d’agrumes. La bouche est fraîche, ronde et gourmande, avec une finale légère et désaltérante.',
     'Il accompagne l’apéritif, les salades, les grillades, la cuisine provençale et les buffets d’été. À servir bien frais, entre 8 et 10 °C.'],
    15006643, 'Bouteille de vin rosé et verre', 32.7),
  nouveauRose('rose-saint-tropez-cotes-de-provence', 'Rosé « Saint-Tropez », Côtes de Provence AOP', 1950, Math.round(569 * 1.2) /* 5,69 € HT */,
    'Un rosé de Provence élaboré autour du golfe de Saint-Tropez. Bouteille de 75 cl.',
    ['Un Côtes de Provence AOP né sur les terroirs du golfe de Saint-Tropez, entre mer et massif des Maures. Il assemble les cépages provençaux, grenache, cinsault et syrah.',
     'Sa robe est rose clair aux reflets saumonés. Le nez est frais et fruité, sur la pêche, les agrumes et les fruits rouges. La bouche est vive et élégante, avec une jolie finale minérale.',
     'Il est idéal à l’apéritif, avec les poissons, les fruits de mer, les grillades et la cuisine du soleil. À servir bien frais, entre 8 et 10 °C.'],
    15006642, 'Verre et bouteille de vin rosé', 32.8),
];
async function rosesCave2(store) {
  if (await store.get('_migr/caveRoses2')) return;
  for (const r of ROSES_2) if (!(await store.get('produits/' + r.slug))) await store.set('produits/' + r.slug, r);
  await store.set('_migr/caveRoses2', { at: new Date().toISOString() });
}

/* Metro = fournisseur principal de toutes les boissons (Jean-Luc, 2026-11-25) ; les autres fournisseurs déjà notés restent derrière */
async function metroCave(store) {
  if (await store.get('_migr/caveMetro1')) return;
  for (const d of await store.list('produits')) {
    const p0 = d.data; if (!p0 || p0.rubrique !== 'boissons') continue;
    const { fournisseur, ...p } = p0;
    const autres = [...(Array.isArray(p0.fournisseurs) ? p0.fournisseurs : []), ...(fournisseur ? [fournisseur] : [])].map(x => String(x).trim()).filter(x => x && x.toLowerCase() !== 'metro');
    await store.set('produits/' + d.id, { ...p, fournisseurs: ['Metro', ...new Set(autres)] });
  }
  await store.set('_migr/caveMetro1', { at: new Date().toISOString() });
}

/* Photos des bouteilles de rosé fournies par Jean-Luc (2026-11-25), sur fond blanc (filigrane du site d'origine effacé sur la Marrenon) */
const PHOTOS_ROSES = {
  'chateau-minuty-prestige-rose': ['/site/c/cave/rose-minuty-prestige.webp', 'Bouteille de Château Minuty Prestige rosé'],
  'marrenon-luberon-classique-rose': ['/site/c/cave/rose-marrenon-classique.webp', 'Bouteille de Marrenon Classique Luberon rosé'],
  'batti-batti-2024-rose': ['/site/c/cave/rose-batti-batti.webp', 'Bouteille de Batti Batti rosé'],
};
async function rosesPhotos(store) {
  if (await store.get('_migr/caveRosesPhotos1')) return;
  for (const [slug, [src, alt]] of Object.entries(PHOTOS_ROSES)) {
    const x = await store.get('produits/' + slug);
    if (x) await store.set('produits/' + slug, { ...x, photos: [{ src, alt }] });
  }
  await store.set('_migr/caveRosesPhotos1', { at: new Date().toISOString() });
}

/* Fiche Barman : vidéo d'une barmaid qui prépare un cocktail à la place de la photo (Jean-Luc, 2026-11-25) */
async function barmanVideo(store) {
  if (await store.get('_migr/barmanVideo1')) return;
  const x = await store.get('produits/barman');
  if (x) await store.set('produits/barman', { ...x, photos: [], video: { src: '/site/v/produits/barman.mp4', poster: '/site/v/produits/barman.jpg' } });
  await store.set('_migr/barmanVideo1', { at: new Date().toISOString() });
}

/* Open bar vins et champagnes : vidéo d'invités qui trinquent au champagne sous les confettis (Jean-Luc, 2026-11-25) */
async function openBarVideo(store) {
  if (await store.get('_migr/openBarVideo1')) return;
  const x = await store.get('produits/open-bar-vins-et-champagnes');
  if (x) await store.set('produits/open-bar-vins-et-champagnes', { ...x, photos: [], video: { src: '/site/v/produits/open-bar-champagne.mp4', poster: '/site/v/produits/open-bar-champagne.jpg' } });
  await store.set('_migr/openBarVideo1', { at: new Date().toISOString() });
}

/* Open bar vins et champagnes (Jean-Luc, 2026-11-25) : le prix = seulement le personnel (barmans + heures supplémentaires, tarifs de la fiche Barman) ;
   les bouteilles consommées sont facturées le lendemain, chèque de caution rendu après paiement */
const OPEN_BAR_PERSONNEL = {
  prixCents: BARMAN_FORFAIT, prixTexte: null, unite: 'barman', min: 1, minimumTexte: null, groupes: [BARMAN_HEURES],
  description: [
    'Mise en place d’un open bar vins et champagnes pour toute la durée de votre événement.',
    'Le prix ci-dessous correspond au personnel : 270 € TTC par barman pour 4 heures de service, puis 39 € TTC par heure supplémentaire. Comptez un barman pour 30 à 40 invités : choisissez le nombre de barmans, puis les heures supplémentaires.',
    'Les bouteilles ne sont pas comprises dans ce prix : vous ne payez que celles que vous aurez consommées, après un minimum de consommation demandé. Elles sont comptées avant le début de votre événement et un inventaire est fait à la fin, tout cela en votre présence.',
    'Un chèque de caution sera demandé pour cette prestation et restitué après le paiement des bouteilles. Une facture des bouteilles consommées vous sera envoyée le lendemain de la prestation pour règlement.',
  ],
  liees: [OPEN_BAR_VC.liees.find(l => l.slug.startsWith('verres'))],
};
async function openBarPersonnel(store) {
  if (await store.get('_migr/openBarPersonnel1')) return;
  const x = await store.get('produits/open-bar-vins-et-champagnes');
  if (x) { const { prixAffiche, ...y } = x; await store.set('produits/open-bar-vins-et-champagnes', { ...y, ...OPEN_BAR_PERSONNEL }); }
  await store.set('_migr/openBarPersonnel1', { at: new Date().toISOString() });
}

/* Rosé Saint-Tropez : photo de la bouteille fournie par Jean-Luc (2026-11-25) */
async function saintTropezPhoto(store) {
  if (await store.get('_migr/caveSaintTropezPhoto1')) return;
  const x = await store.get('produits/rose-saint-tropez-cotes-de-provence');
  if (x) await store.set('produits/rose-saint-tropez-cotes-de-provence', { ...x, photos: [{ src: '/site/c/cave/rose-saint-tropez.webp', alt: 'Bouteille de rosé Saint-Tropez' }] });
  await store.set('_migr/caveSaintTropezPhoto1', { at: new Date().toISOString() });
}

/* Vidéos sur toutes les fiches Open bars & cocktails (Jean-Luc, 2026-11-25), vraies vidéos libres Pexels */
const VIDEOS_BARS = {
  'bar-a-shots-a-volonte-1-h-30': 'bar-a-shots',
  'nos-open-bars': 'open-bar-champagne-service',
  'sangria-maison-au-litre': 'sangria',
  'open-bar-alcools-forts-a-volonte-5-h': 'open-bar-alcools-forts',
};
async function barsVideos(store) {
  if (await store.get('_migr/barsVideos1')) return;
  for (const [slug, f] of Object.entries(VIDEOS_BARS)) {
    const x = await store.get('produits/' + slug);
    if (x) await store.set('produits/' + slug, { ...x, photos: [], video: { src: `/site/v/produits/${f}.mp4`, poster: `/site/v/produits/${f}.jpg` } });
  }
  await store.set('_migr/barsVideos1', { at: new Date().toISOString() });
}

/* Open bar vins et champagnes (Jean-Luc, 2026-11-25) : une seule phrase à côté du prix ; ses explications sous la photo, sans montants
   (le prix est affiché à côté) */
const OPEN_BAR_TEXTES = {
  extrait: 'Mise en place d’un open bar vins et champagnes pour toute la durée de votre événement.',
  description: ['Mise en place d’un open bar vins et champagnes pour toute la durée de votre événement.'],
  sousPhoto: [
    'Le prix correspond au personnel : 4 heures de service par barman, puis les heures supplémentaires que vous choisissez. Comptez un barman pour 30 à 40 invités : choisissez le nombre de barmans, puis les heures supplémentaires.',
    'Les bouteilles ne sont pas comprises dans ce prix : vous ne payez que celles que vous aurez consommées, après un minimum de consommation demandé. Elles sont comptées avant le début de votre événement et un inventaire est fait à la fin, tout cela en votre présence.',
    'Un chèque de caution sera demandé pour cette prestation et restitué après le paiement des bouteilles. Une facture des bouteilles consommées vous sera envoyée le lendemain de la prestation pour règlement.',
  ],
  sousPhotoAuto: false,
};
async function openBarTextes(store) {
  if (await store.get('_migr/openBarTextes1')) return;
  const x = await store.get('produits/open-bar-vins-et-champagnes');
  if (x) await store.set('produits/open-bar-vins-et-champagnes', { ...x, ...OPEN_BAR_TEXTES });
  await store.set('_migr/openBarTextes1', { at: new Date().toISOString() });
}

/* Pepsi Max (Jean-Luc, 2026-11-25) : 3,50 € TTC, achat 2 € HT (Metro) ; photo libre d'un verre de cola en attendant sa photo de bouteille
   (pas de photo libre d'une bouteille de Pepsi Max classique) */
async function pepsiMax(store) {
  if (await store.get('_migr/cavePepsiMax1')) return;
  if (!(await store.get('produits/pepsi-max-1-5-l'))) await store.set('produits/pepsi-max-1-5-l', {
    id: 'pepsi-max-1-5-l', slug: 'pepsi-max-1-5-l', rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'sodas', titre: 'Pepsi Max (1,5 L)',
    prixCents: 350, coutCents: Math.round(200 * 1.1) /* 2 € HT */, fournisseurs: ['Metro'], prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null,
    extrait: 'Pepsi Max sans sucre, grande bouteille de 1,5 litre à partager.', description: ['Pepsi Max sans sucres, le goût du cola en version zéro sucre, grande bouteille de 1,5 litre à partager.', FRAIS],
    sections: [], details: [], photos: [{ src: px(15756420), alt: 'Verre de cola avec des glaçons' }], video: null, groupes: [], variantes: [], regles: {},
    ordre: 14.7, statut: 'visible', maison: false, tva: 10, allergenes: [], aCompleter: false, createdAt: new Date().toISOString(),
  });
  await store.set('_migr/cavePepsiMax1', { at: new Date().toISOString() });
}

/* Pepsi Max : photo de la bouteille de 1 L fournie par Jean-Luc (2026-11-25) → format 1 L */
async function pepsiMaxPhoto(store) {
  if (await store.get('_migr/cavePepsiMax2')) return;
  const x = await store.get('produits/pepsi-max-1-5-l');
  if (x) await store.set('produits/pepsi-max-1-5-l', { ...x, titre: 'Pepsi Max Zéro sucres (1 L)',
    extrait: 'Pepsi Max zéro sucres, bouteille de 1 litre à partager.', description: ['Pepsi Max zéro sucres, le goût du cola sans sucres, bouteille de 1 litre à partager.', FRAIS],
    photos: [{ src: '/site/c/cave/pepsi-max-1-l.webp', alt: 'Bouteille de Pepsi Max zéro sucres 1 L' }] });
  await store.set('_migr/cavePepsiMax2', { at: new Date().toISOString() });
}

/* Jus Alain Milliat : photos des bouteilles fournies par Jean-Luc (2026-11-25) */
const PHOTOS_JUS = {
  'jus-de-pomme-alain-milliat-1-l': ['/site/c/cave/jus-pomme-alain-milliat.webp', 'Bouteille de jus de pomme Alain Milliat 1 L'],
  'jus-d-orange-alain-milliat-1-l': ['/site/c/cave/jus-orange-alain-milliat.webp', 'Bouteille de jus d’orange Alain Milliat 1 L'],
};
async function jusPhotos(store) {
  if (await store.get('_migr/caveJusPhotos1')) return;
  for (const [slug, [src, alt]] of Object.entries(PHOTOS_JUS)) {
    const x = await store.get('produits/' + slug);
    if (x) await store.set('produits/' + slug, { ...x, photos: [{ src, alt }] });
  }
  await store.set('_migr/caveJusPhotos1', { at: new Date().toISOString() });
}

/* Nectar de pêche blanche Alain Milliat : photo de la bouteille fournie par Jean-Luc (2026-11-25), nom aligné sur l'étiquette */
async function pechePhoto(store) {
  if (await store.get('_migr/cavePechePhoto1')) return;
  const x = await store.get('produits/jus-de-peche-alain-milliat-1-l');
  if (x) await store.set('produits/jus-de-peche-alain-milliat-1-l', { ...x, titre: 'Nectar de pêche blanche Alain Milliat (1 L)',
    extrait: 'Nectar de pêche blanche artisanal Alain Milliat, bouteille de 1 litre.',
    description: ['Nectar de pêche blanche artisanal de la maison Alain Milliat, bouteille de verre de 1 litre.', FRAIS],
    photos: [{ src: '/site/c/cave/nectar-peche-blanche-alain-milliat.webp', alt: 'Bouteille de nectar de pêche blanche Alain Milliat 1 L' }] });
  await store.set('_migr/cavePechePhoto1', { at: new Date().toISOString() });
}

/* Bordeaux rosé Château Manoir de Valette : photo de la bouteille fournie par Jean-Luc et nom aligné sur l'étiquette (2026-11-25) */
async function valettePhoto(store) {
  if (await store.get('_migr/caveValettePhoto1')) return;
  const x = await store.get('produits/bordeaux-rose-manoir-de-la-valette');
  if (x) {
    const fix = t => typeof t === 'string' ? t.replace(/Manoir de la Valette/g, 'Château Manoir de Valette') : t;
    await store.set('produits/bordeaux-rose-manoir-de-la-valette', { ...x, titre: 'Bordeaux rosé Château Manoir de Valette AOP',
      extrait: fix(x.extrait), description: Array.isArray(x.description) ? x.description.map(fix) : x.description,
      photos: [{ src: '/site/c/cave/rose-manoir-de-valette.webp', alt: 'Bouteille de Bordeaux rosé Château Manoir de Valette' }] });
  }
  await store.set('_migr/caveValettePhoto1', { at: new Date().toISOString() });
}

/* Vins blancs : photos des bouteilles fournies par Jean-Luc ; Petit Balthazar renommé comme son étiquette (2026-11-25) */
const PHOTOS_BLANCS = {
  'maison-orcia-viognier-blanc': ['/site/c/cave/blanc-maison-orcia-viognier.webp', 'Bouteille de Maison Orcia Viognier'],
  'jean-des-valanges-chardonnay-blanc': ['/site/c/cave/blanc-jean-des-valanges-chardonnay.webp', 'Bouteille de Jean des Valanges Chardonnay'],
  'pierrick-harang-petit-balthazar-bio-blanc': ['/site/c/cave/blanc-petit-balthazar-bio.webp', 'Bouteille de Le Petit Balthazar Viognier Sauvignon blanc'],
};
async function blancsPhotos(store) {
  if (await store.get('_migr/caveBlancsPhotos1')) return;
  for (const [slug, [src, alt]] of Object.entries(PHOTOS_BLANCS)) {
    const x = await store.get('produits/' + slug);
    if (!x) continue;
    const y = { ...x, photos: [{ src, alt }] };
    if (slug.includes('balthazar')) Object.assign(y, { titre: 'Le Petit Balthazar Viognier Sauvignon blanc bio, Pays d’Oc',
      extrait: 'Viognier et sauvignon blanc issus de l’agriculture biologique, Pays d’Oc, bouteille de 75 cl.',
      description: ['Un vin blanc bio du Pays d’Oc, assemblage de viognier et de sauvignon blanc : vif, fruité et aromatique.', 'Bouteille de 75 cl. ' + TIRE] });
    await store.set('produits/' + slug, y);
  }
  await store.set('_migr/caveBlancsPhotos1', { at: new Date().toISOString() });
}

/* Eaux Cristaline : bouteille entière, droite et centrée sur fond blanc comme les autres bouteilles ; gazeuse à 2,50 € TTC (Jean-Luc, 2026-11-25) */
async function eauxBouteilles(store) {
  if (await store.get('_migr/caveEauxBouteilles1')) return;
  for (const [slug, src, alt] of [
    ['eau-plate-cristaline-1-5-l', '/site/c/cave/cristaline-plate-bouteille.webp', 'Bouteille d’eau plate Cristaline 1,5 L'],
    ['eau-petillante-1-5-l', '/site/c/cave/cristaline-gazeuse-bouteille.webp', 'Bouteille de Cristaline gazéifiée 1,5 L']]) {
    const x = await store.get('produits/' + slug);
    if (x) await store.set('produits/' + slug, { ...x, photos: [{ src, alt }], ...(slug === 'eau-petillante-1-5-l' ? { prixCents: 250 } : {}) });
  }
  await store.set('_migr/caveEauxBouteilles1', { at: new Date().toISOString() });
}

/* Vins rouges : photos des bouteilles fournies par Jean-Luc ; Terre d'Église « Erémi » masqué et remplacé par
   l'Hermitage de Maison Les Alexandrins (2026-11-25). Prix de l'Hermitage repris de l'Erémi en attendant le sien. */
const PHOTOS_ROUGES = {
  'chateau-malijay-mistral-gourmand-rouge': ['rouge-malijay-mistral-gourmand', 'Bouteille de vin rouge Château Malijay'],
  'jean-des-valanges-pinot-noir-rouge': ['rouge-jean-des-valanges-pinot-noir', 'Bouteille de Jean des Valanges Pinot noir'],
  'chateau-la-gordonne-verite-du-terroir': ['rouge-la-gordonne-verite-du-terroir', 'Bouteille de Château La Gordonne rouge'],
  'instant-pinot-noir-2022-rouge': ['rouge-bourgogne-pinot-noir', 'Bouteille de Bourgogne Pinot noir'],
  'armand-d-artois-cotes-du-rhone-rouge': ['rouge-armand-d-artois', 'Bouteille de Côtes-du-Rhône Armand Dartois'],
  'jean-degaves-bordeaux-aop-rouge': ['rouge-jean-degaves-bordeaux', 'Bouteille de Bordeaux rouge'],
  'nuiton-beaunoy-hautes-cotes-de-beaune-grande-cuvee-rouge': ['rouge-nuiton-beaunoy', 'Bouteille de Bourgogne rouge Nuiton-Beaunoy'],
};
async function rougesPhotos(store) {
  if (await store.get('_migr/caveRougesPhotos1')) return;
  for (const [slug, [f, alt]] of Object.entries(PHOTOS_ROUGES)) {
    const x = await store.get('produits/' + slug);
    if (x) await store.set('produits/' + slug, { ...x, photos: [{ src: '/site/c/cave/' + f + '.webp', alt }] });
  }
  const e = await store.get('produits/vin-rouge-terre-d-eglise-eremi');
  if (e) {
    await store.set('produits/vin-rouge-terre-d-eglise-eremi', { ...e, statut: 'masque', masqueCave: true });
    const slug = 'maison-les-alexandrins-hermitage-rouge';
    if (!(await store.get('produits/' + slug))) {
      const extrait = 'Hermitage rouge AOC de la Maison Les Alexandrins, vallée du Rhône, bouteille de 75 cl.';
      await store.set('produits/' + slug, { ...e, id: slug, slug, titre: 'Maison Les Alexandrins Hermitage AOC, vin rouge', extrait,
        description: ['Un grand rouge de la vallée du Rhône, issu de la colline de l’Hermitage : une syrah profonde et élégante, aux notes de fruits noirs et d’épices, pour les belles tables.', 'Bouteille de 75 cl. ' + TIRE],
        sousPhoto: '', sousPhotoAuto: false, photos: [{ src: '/site/c/cave/rouge-alexandrins-hermitage.webp', alt: 'Bouteille d’Hermitage rouge Maison Les Alexandrins' }],
        statut: 'visible', masqueCave: false, createdAt: new Date().toISOString() });
    }
  }
  await store.set('_migr/caveRougesPhotos1', { at: new Date().toISOString() });
}

/* Eaux : Evian 1,5 L et San Pellegrino 1,5 L remplacent les deux Cristaline (masquées), 1,99 € TTC chacune,
   photos fournies par Jean-Luc (2026-11-25) */
const EAUX_2 = [
  ['eau-plate-cristaline-1-5-l', 'eau-evian-1-5-l', 'Eau minérale Evian (1,5 L)', '/site/c/cave/evian-1-5-l.webp', 'Bouteille d’eau minérale Evian 1,5 L',
    'Eau minérale naturelle plate Evian, bouteille de 1,5 litre, vendue à l’unité.',
    'Eau minérale naturelle des Alpes françaises, plate et légère, bouteille de 1,5 litre vendue à l’unité.'],
  ['eau-petillante-1-5-l', 'eau-san-pellegrino-1-5-l', 'Eau gazeuse San Pellegrino (1,5 L)', '/site/c/cave/san-pellegrino.webp', 'Bouteille d’eau gazeuse San Pellegrino',
    'Eau minérale naturelle gazeuse San Pellegrino, bouteille de 1,5 litre, vendue à l’unité.',
    'Eau minérale naturelle italienne aux fines bulles, idéale à table, bouteille de 1,5 litre vendue à l’unité.'],
];
async function eauxEvianPellegrino(store) {
  if (await store.get('_migr/caveEaux2')) return;
  const now = new Date().toISOString();
  for (const [ancien, slug, titre, src, alt, extrait, texte] of EAUX_2) {
    const a = await store.get('produits/' + ancien);
    if (!a) continue;
    if (!(await store.get('produits/' + slug))) await store.set('produits/' + slug, { ...a, id: slug, slug, titre, extrait, description: [texte, FRAIS],
      photos: [{ src, alt }], prixCents: 199, sousPhoto: '', sousPhotoAuto: false, statut: 'visible', masqueCave: false, createdAt: now });
    await store.set('produits/' + ancien, { ...a, statut: 'masque', masqueCave: true });
  }
  const rb = await store.get('rubriques/boissons');
  if (rb) await store.set('rubriques/boissons', { ...rb, photosSections: { ...(rb.photosSections || {}), eaux: '/site/c/cave/vignette-eaux-evian-pellegrino.webp' } });
  await store.set('_migr/caveEaux2', { at: now });
}

/* Evian 1,5 L : 2,50 € TTC, achat 1,20 € HT ; San Pellegrino : 3,50 € TTC, achat 2,20 € HT (Jean-Luc, 2026-11-25).
   coutCents est stocké TTC (HT × 1,10). */
async function eauxPrix2(store) {
  if (await store.get('_migr/caveEaux3')) return;
  for (const [slug, prixCents, coutCents] of [['eau-evian-1-5-l', 250, 132], ['eau-san-pellegrino-1-5-l', 350, 242]]) {
    const x = await store.get('produits/' + slug);
    if (x) await store.set('produits/' + slug, { ...x, prixCents, coutCents });
  }
  await store.set('_migr/caveEaux3', { at: new Date().toISOString() });
}

/* Evian 1,5 L : achat corrigé à 0,90 € HT (Jean-Luc, 2026-11-25) */
async function evianAchat(store) {
  if (await store.get('_migr/caveEvianAchat1')) return;
  const x = await store.get('produits/eau-evian-1-5-l');
  if (x) await store.set('produits/eau-evian-1-5-l', { ...x, coutCents: 99 });
  await store.set('_migr/caveEvianAchat1', { at: new Date().toISOString() });
}

/* Open bar champagne (fiche « nos-open-bars ») comme l'open bar vins et champagnes (Jean-Luc, 2026-11-25) : plus de « Sur devis »,
   le prix de base est le personnel (270 € TTC par barman pour 4 h, 1 à 5 barmans, heures supplémentaires à 39 €) ;
   bar à cocktails et verres proposés à droite, le pack traiteur reste en option. */
const OPEN_BAR_CHAMPAGNE = {
  prixCents: BARMAN_FORFAIT, prixTexte: null, unite: 'barman', min: 1, minimumTexte: null, groupes: [BARMAN_HEURES],
  extrait: 'Mise en place d’un open bar champagne pour toute la durée de votre événement.',
  description: ['Mise en place d’un open bar champagne pour toute la durée de votre événement.'],
  sousPhoto: [
    'Nous mettons à votre disposition le personnel nécessaire selon le nombre de vos invités, avec au minimum un barman. Le prix correspond à ce personnel : 4 heures de service par barman, puis les heures supplémentaires que vous choisissez. Comptez un barman pour 30 à 40 invités : choisissez de 1 à 5 barmans.',
    'Vous composez ensuite votre bar à votre goût : ajoutez si vous le souhaitez le pack traiteur, le bar à cocktails ou de vrais verres, dans le cadre à droite.',
    'Les bouteilles ne sont pas comprises dans ce prix : vous ne payez que celles que vous aurez consommées, après un minimum de consommation demandé. Elles sont comptées avant le début de votre événement et un inventaire est fait à la fin, tout cela en votre présence.',
    'Un chèque de caution sera demandé pour cette prestation et restitué après le paiement des bouteilles. Une facture des bouteilles consommées vous sera envoyée le lendemain de la prestation pour règlement.',
  ],
  sousPhotoAuto: false,
};
async function openBarChampagne(store) {
  if (await store.get('_migr/openBarChampagne1')) return;
  const x = await store.get('produits/nos-open-bars');
  if (x) {
    const { prixAffiche, ...y } = x;
    const props = [...(y.propositions || [])];
    if (!props.some(b => (b.slugs || []).includes('bar-a-cocktails-4-h-au-cocktail')))
      props.push({ titre: 'À ajouter à votre open bar', slugs: ['bar-a-cocktails-4-h-au-cocktail', 'verres-en-verre-vin-coupes-a-champagne'] });
    await store.set('produits/nos-open-bars', { ...y, ...OPEN_BAR_CHAMPAGNE, propositions: props });
  }
  await store.set('_migr/openBarChampagne1', { at: new Date().toISOString() });
}

/* Vins rouges (Jean-Luc, 2026-11-25) : prix d'achat HT = prix de vente TTC ÷ 1,20 × 0,80 (20 % de marge sur le HT).
   coutCents est stocké TTC (HT × 1,20), soit prix de vente × 0,80. Prix de vente inchangés. */
async function rougesAchat(store) {
  if (await store.get('_migr/caveRougesAchat1')) return;
  for (const { id, data: x } of await store.list('produits')) {
    if (!x || x.rangement !== 'vins-rouges' || x.statut === 'masque' || x.prixCents == null) continue;
    await store.set('produits/' + id, { ...x, coutCents: Math.round(x.prixCents * 0.8) });
  }
  await store.set('_migr/caveRougesAchat1', { at: new Date().toISOString() });
}

/* Jus Tropicana 1 L (Jean-Luc, 2026-11-29) : orange, pomme et ananas, 4,50 € TTC la bouteille, achat 2,49 € HT
   (coutCents stocké TTC : HT × 1,10, comme les autres softs). Placés avant les Alain Milliat : le compositeur
   cocktails/buffets français prend le jus d'orange le moins cher, donc le Tropicana.
   Photos : Open Food Facts (licence CC BY-SA), sources dans data/credits-photos-univers.md. */
const TROPICANA = [
  { slug: 'jus-d-orange-tropicana-1-l', titre: 'Jus d’orange Tropicana (1 L)', ordre: 8.1, photo: ['/site/c/cave/tropicana-orange-1-l.webp', 'Bouteille de jus d’orange Tropicana Pure Premium 1 L'],
    extrait: 'Pur jus d’orange Tropicana Pure Premium, sans pulpe, bouteille de 1 litre.', description: ['Pur jus d’orange Tropicana Pure Premium, sans pulpe et sans sucres ajoutés, bouteille de 1 litre à partager.', FRAIS] },
  { slug: 'jus-de-pomme-tropicana-1-l', titre: 'Jus de pomme Tropicana (1 L)', ordre: 8.2, photo: ['/site/c/cave/tropicana-pomme-1-l.webp', 'Bouteille de jus de pomme Tropicana 1 L'],
    extrait: 'Pur jus de pommes pressées Tropicana, bouteille de 1 litre.', description: ['Pur jus de pommes pressées Tropicana, pommes d’origine France, sans sucres ajoutés, bouteille de 1 litre à partager.', FRAIS] },
  { slug: 'jus-d-ananas-tropicana-1-l', titre: 'Jus d’ananas Tropicana (1 L)', ordre: 8.3, photo: ['/site/c/cave/tropicana-ananas-plaisir-1-l.webp', 'Bouteille de Tropicana Pure Premium Ananas Plaisir 1 L'],
    extrait: 'Tropicana Pure Premium Ananas Plaisir, 100 % pur jus, bouteille de 1 litre.', description: ['Tropicana Pure Premium Ananas Plaisir, 100 % pur jus de fruits sans sucres ajoutés, bouteille de 1 litre à partager.', FRAIS] },
];
async function tropicanaCave(store) {
  if (await store.get('_migr/caveTropicana1')) return;
  for (const x of TROPICANA) {
    if (await store.get('produits/' + x.slug)) continue;
    await store.set('produits/' + x.slug, {
      id: x.slug, slug: x.slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'jus', titre: x.titre,
      prixCents: 590, coutCents: Math.round(249 * 1.1) /* 2,49 € HT */, fournisseurs: ['Metro'], prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null,
      extrait: x.extrait, description: x.description, sections: [], details: [], photos: [{ src: x.photo[0], alt: x.photo[1] }], video: null, groupes: [], variantes: [], regles: {},
      ordre: x.ordre, statut: 'visible', maison: false, tva: 10, allergenes: [], aCompleter: false, createdAt: new Date().toISOString(),
    });
  }
  await store.set('_migr/caveTropicana1', { at: new Date().toISOString() });
}

/* Tropicana ananas : photo de la bouteille fournie par Jean-Luc (2026-11-29), à la place de la photo d'Open Food Facts */
async function tropicanaAnanasPhoto(store) {
  if (await store.get('_migr/caveTropicanaAnanas1')) return;
  const x = await store.get('produits/jus-d-ananas-tropicana-1-l');
  if (x) await store.set('produits/jus-d-ananas-tropicana-1-l', { ...x, photos: [{ src: '/site/c/cave/tropicana-ananas-plaisir-1-l.webp', alt: 'Bouteille de Tropicana Pure Premium Ananas Plaisir 1 L' }] });
  await store.set('_migr/caveTropicanaAnanas1', { at: new Date().toISOString() });
}

/* Coca-Cola normal (Jean-Luc, 2026-11-29) : indispensable dans les softs des devis automatiques ; fiche 1,5 L à 5,50 € TTC,
   comme le Coca Zéro. Une fois : créée si elle manque, remise en ligne si elle a été masquée. */
/* Planteur maison (Jean-Luc, 2026-11-29) : proposé par le compositeur antillais (1 litre pour 3 invités). Fiche permanente
   dans La cave, créée une fois au prix et avec la photo de la fiche « Planteur · 1 litre » du menu de Noël. */
async function planteurMaison(store) {
  if (await store.get('_migr/planteurMaison1')) return;
  if (!(await store.get('produits/planteur-maison'))) {
    const n = await store.get('produits/planteur-noel');
    await store.set('produits/planteur-maison', {
      id: 'planteur-maison', slug: 'planteur-maison', rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'alcools-forts', titre: 'Planteur maison · 1 litre',
      prixCents: n?.prixCents > 0 ? n.prixCents : 1800, coutCents: null, prixTexte: null, unite: 'litre', min: 1, minimumTexte: null,
      extrait: 'Notre planteur maison aux jus de fruits exotiques et au rhum agricole, en bouteille d’un litre. À consommer avec modération.',
      description: ['Notre planteur maison aux jus de fruits exotiques et au rhum agricole, en bouteille d’un litre : comptez 1 litre pour 3 invités.', 'À consommer avec modération.'],
      sections: [], details: [], photos: (n?.photos || []).map(x => ({ ...x, alt: 'Planteur maison' })), video: null, groupes: [], variantes: [], regles: {}, ordre: 60, statut: 'visible', maison: true, tva: 20,
      allergenes: [], aCompleter: false, createdAt: new Date().toISOString(),
    });
  }
  await store.set('_migr/planteurMaison1', { at: new Date().toISOString() });
}
/* Bière Heineken 33 cl (Jean-Luc, 2026-11-30) : ajoutée aux boissons du moteur Cocktails & buffets français.
   Fiche créée une fois dans La cave (section Bières), MASQUÉE et sans prix : elle passe en ligne, et dans le moteur,
   dès que Jean-Luc saisit son prix de vente TTC et la remet « visible ». La section Bières est ajoutée après les jus.
   Photo sans marque : verre recadré de « Berber limited Edition, 2019 » (Wikimedia Commons, CC BY-SA 4.0). */
async function biereHeineken(store) {
  if (await store.get('_migr/biereHeineken1')) return;
  if (!(await store.get('produits/heineken-canette-33-cl'))) {
    await store.set('produits/heineken-canette-33-cl', {
      id: 'heineken-canette-33-cl', slug: 'heineken-canette-33-cl', rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'bieres', titre: 'Bière Heineken · canette 33 cl',
      prixCents: null, coutCents: null, prixTexte: null, unite: 'canette', min: 1, minimumTexte: null,
      extrait: 'La bière blonde Heineken en canette de 33 cl, servie bien fraîche. À consommer avec modération.',
      description: ['La bière blonde Heineken en canette de 33 cl, livrée prête à servir bien fraîche.', 'À consommer avec modération.'],
      sections: [], details: [], photos: [{ src: '/site/c/cave/biere-blonde-verre.webp', alt: 'Verre de bière blonde bien fraîche' }], video: null, groupes: [], variantes: [], regles: {}, ordre: 50, statut: 'masque', tva: 20,
      allergenes: ['Gluten (orge)'], aCompleter: true, createdAt: new Date().toISOString(),
    });
  }
  const rb = await store.get('rubriques/boissons');
  if (rb && Array.isArray(rb.ordreSections) && !rb.ordreSections.includes('bieres')) {
    const o = [...rb.ordreSections], i = o.indexOf('jus');
    o.splice(i < 0 ? o.length : i + 1, 0, 'bieres');
    await store.set('rubriques/boissons', { ...rb, ordreSections: o,
      titresSections: { ...(rb.titresSections || {}), bieres: rb.titresSections?.bieres || 'Bières' },
      photosSections: { ...(rb.photosSections || {}), bieres: rb.photosSections?.bieres || '/site/c/cave/biere-blonde-verre.webp' } });
  }
  await store.set('_migr/biereHeineken1', { at: new Date().toISOString() });
}
/* Prix de la Heineken 33 cl donnés par Jean-Luc (2026-11-30) : 2,90 € TTC la canette à la vente, 1,50 € à l'achat ; fiche mise en ligne. */
async function biereHeinekenPrix(store) {
  if (await store.get('_migr/biereHeinekenPrix1')) return;
  const x = await store.get('produits/heineken-canette-33-cl');
  if (x) await store.set('produits/heineken-canette-33-cl', { ...x, prixCents: 290, coutCents: 150, statut: 'visible', aCompleter: false });
  await store.set('_migr/biereHeinekenPrix1', { at: new Date().toISOString() });
}
/* Bière chinoise Tsingtao 33 cl (Jean-Luc, 2026-11-30) : la bière du moteur Buffet chinois (à la place de la Heineken).
   Créée une fois dans La cave, section Bières : 4,90 € TTC, achat 3 € (prix de Jean-Luc) ; photo sans marque (verre de bière blonde). */
async function biereTsingtao(store) {
  if (await store.get('_migr/biereTsingtao1')) return;
  if (!(await store.get('produits/tsingtao-33-cl'))) {
    await store.set('produits/tsingtao-33-cl', {
      id: 'tsingtao-33-cl', slug: 'tsingtao-33-cl', rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'bieres', titre: 'Bière chinoise Tsingtao · 33 cl',
      prixCents: 490, coutCents: 300, prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null,
      extrait: 'La bière blonde chinoise Tsingtao, légère et rafraîchissante, en 33 cl. Parfaite avec un buffet chinois. À consommer avec modération.',
      description: ['La bière blonde chinoise Tsingtao, légère et rafraîchissante, en 33 cl : l’accord naturel d’un buffet chinois.', 'À consommer avec modération.'],
      sections: [], details: [], photos: [{ src: '/site/c/cave/biere-blonde-verre.webp', alt: 'Verre de bière blonde bien fraîche' }], video: null, groupes: [], variantes: [], regles: {}, ordre: 51, statut: 'visible', tva: 20,
      allergenes: ['Gluten (orge)'], aCompleter: false, createdAt: new Date().toISOString(),
    });
  }
  await store.set('_migr/biereTsingtao1', { at: new Date().toISOString() });
}
async function cocaNormal(store) {
  if (await store.get('_migr/cocaNormal1')) return;
  const x = await store.get('produits/coca-cola-1-5-l'), d = SODAS_COCA[0];
  if (!x) await store.set('produits/' + d.slug, {
    id: d.slug, slug: d.slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'sodas', titre: d.titre, prixCents: 550, coutCents: null, prixTexte: null,
    unite: 'bouteille', min: 1, minimumTexte: null, extrait: d.extrait, description: d.description, sections: [], details: [],
    photos: [{ src: d.photo[0], alt: d.photo[1] }], video: null, groupes: [], variantes: [], regles: {}, ordre: d.ordre, statut: 'visible', maison: false, tva: 10,
    allergenes: [], aCompleter: false, createdAt: new Date().toISOString(),
  });
  else if (x.statut === 'masque' || !(x.prixCents > 0)) await store.set('produits/coca-cola-1-5-l', { ...x, statut: 'visible', prixCents: x.prixCents > 0 ? x.prixCents : 550 });
  await store.set('_migr/cocaNormal1', { at: new Date().toISOString(), avant: x ? x.statut || 'visible' : 'absente' });
}

/* Tropicana : prix de vente 5,90 € TTC la bouteille sur toutes les fiches Tropicana (Jean-Luc, 2026-11-30), prix d'achat inchangé */
async function tropicanaPrix(store) {
  if (await store.get('_migr/caveTropicanaPrix1')) return;
  for (const { id, data: x } of await store.list('produits')) {
    if (!x || x.rubrique !== 'boissons' || !/tropicana/i.test(x.titre || '')) continue;
    /* le texte Google rempli automatiquement citait l'ancien prix */
    const prix = t => typeof t === 'string' ? t.replace(/4,50\s*€/g, '5,90 €') : t;
    const y = { ...x, prixCents: 590, seoDescription: prix(x.seoDescription) };
    if (x.seoAuto && typeof x.seoAuto === 'object') y.seoAuto = { ...x.seoAuto, description: prix(x.seoAuto.description) };
    await store.set('produits/' + id, y);
  }
  await store.set('_migr/caveTropicanaPrix1', { at: new Date().toISOString() });
}

async function initCave(store) {
  await prixCave(store);
  if (await store.get('_migr/caveCercle')) { await openBarCave(store); await sodasCave(store); await vinsCave(store); await eauxCave(store); await cocaPhotos(store); await cristalineGaz(store); await cristalinePlate(store); await caveBandeauBadoit(store); await barmanSousPhoto(store); await barmanPrix(store); await alcoolsBlanc(store); await vinsRouges2(store); await barCocktailsMin(store); await barCocktailsVideo(store); await barCocktailsTexte(store); await barCocktailsRetablir(store); await valettePrix(store); await minutyCave(store); await rosesCave2(store); const k = await ajoutsCave(store); await metroCave(store); await barmanHeuresSup(store); await rosesPhotos(store); await barmanVideo(store); await openBarVideo(store); await openBarPersonnel(store); await saintTropezPhoto(store); await barsVideos(store); await openBarTextes(store); await pepsiMax(store); await pepsiMaxPhoto(store); await jusPhotos(store); await pechePhoto(store); await valettePhoto(store); await blancsPhotos(store); await eauxBouteilles(store); await rougesPhotos(store); await eauxEvianPellegrino(store); await eauxPrix2(store); await evianAchat(store); await openBarChampagne(store); await rougesAchat(store); await tropicanaCave(store); await tropicanaAnanasPhoto(store); await tropicanaPrix(store); await cocaNormal(store); await planteurMaison(store); await biereHeineken(store); await biereHeinekenPrix(store); await biereTsingtao(store); return k; }
  const now = new Date().toISOString();
  let n = 0;
  for (const d of await store.list('produits')) {
    const x = d.data;
    if (!x || x.rubrique !== 'boissons') continue;
    const id = x.slug || d.id;
    if (CAVE_GARDEES[id]) {
      const maj = { ...x, rangement: CAVE_GARDEES[id] };
      if (id === 'champagne-andre-diligent') Object.assign(maj, CHAMPAGNE, { ordre: 0, minimumTexte: null, statut: 'visible' });
      await store.set('produits/' + d.id, maj);
    } else if (x.statut !== 'masque' && !CAVE_PRODUITS.some(p => p[1] === id)) {
      await store.set('produits/' + d.id, { ...x, statut: 'masque', masqueCave: true });
    }
  }
  for (const [ordre, [rangement, slug, titre, prixCents, tva, extrait, description, src, alt]] of CAVE_PRODUITS.entries()) {
    if (await store.get('produits/' + slug)) continue;
    await store.set('produits/' + slug, {
      id: slug, slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement, titre, prixCents, coutCents: null, prixTexte: null,
      unite: 'bouteille', min: 1, minimumTexte: null, extrait, description, sections: [], details: [],
      photos: [{ src, alt }], video: null, groupes: [], variantes: [], regles: {}, ordre: 10 + ordre, statut: 'visible', maison: false, tva,
      allergenes: tva === 20 && /vin|champagne/i.test(titre) ? ['Sulfites'] : [], aCompleter: false, createdAt: now,
    });
    n++;
  }
  const rb = await store.get('rubriques/boissons');
  if (rb) {
    const ancienne = !rb.introTexte || /Bourgogne, à Bordeaux/.test(rb.introTexte);
    await store.set('rubriques/boissons', {
      ...rb, parSections: true, tuilesSections: true, sectionsVedette: ['champagne'],
      ordreSections: CAVE_SECTIONS.map(s => s[0]),
      titresSections: { ...Object.fromEntries(CAVE_SECTIONS.map(s => [s[0], s[1]])), ...(rb.titresSections || {}) },
      photosSections: { ...Object.fromEntries(CAVE_SECTIONS.map(s => [s[0], s[2]])), ...(rb.photosSections || {}) },
      ...(ancienne ? { introTitre: INTRO_CAVE[0], introTexte: INTRO_CAVE[1] } : {}),
    });
  }
  await store.set('_migr/caveCercle', { at: now, crees: n });
  await openBarCave(store);
  await sodasCave(store);
  await vinsCave(store);
  await eauxCave(store);
  await cocaPhotos(store);
  await cristalineGaz(store);
  await cristalinePlate(store);
  await caveBandeauBadoit(store);
  await barmanSousPhoto(store);
  await barmanPrix(store);
  await alcoolsBlanc(store);
  await vinsRouges2(store);
  await barCocktailsMin(store);
  await barCocktailsVideo(store);
  await barCocktailsTexte(store);
  await barCocktailsRetablir(store);
  await valettePrix(store);
  await minutyCave(store);
  await rosesCave2(store);
  const k = await ajoutsCave(store); await metroCave(store); await barmanHeuresSup(store); await rosesPhotos(store); await barmanVideo(store); await openBarVideo(store); await openBarPersonnel(store); await saintTropezPhoto(store); await barsVideos(store); await openBarTextes(store); await pepsiMax(store); await pepsiMaxPhoto(store); await jusPhotos(store); await pechePhoto(store); await valettePhoto(store); await blancsPhotos(store); await eauxBouteilles(store); await rougesPhotos(store); await eauxEvianPellegrino(store); await eauxPrix2(store); await evianAchat(store); await openBarChampagne(store); await rougesAchat(store); await tropicanaCave(store); await tropicanaAnanasPhoto(store); await tropicanaPrix(store); await cocaNormal(store); await planteurMaison(store); await biereHeineken(store); await biereHeinekenPrix(store); await biereTsingtao(store); return n + k;
}

module.exports = { texteBarCocktails, BARMAN, OPEN_BAR_VC, CAVE_SECTIONS, CAVE_PRODUITS, AJOUTS_CAVE, CAVE_GARDEES, INTRO_CAVE, ttc, initCave };
