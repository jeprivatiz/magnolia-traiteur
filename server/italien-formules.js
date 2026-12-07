'use strict';
/* Page Buffet italien enrichie (Jean-Luc, 2026-12-07 : « ma page italienne est très pauvre… il faut vraiment que la page soit
   belle et qu'on ait plus de choix »).
   - Le buffet existant (entrée + plat + dessert, 28,60 €) est renommé « Bella Italia » (« le nom buffet italien qui est pas beau »),
     sa vidéo qui faisait IA est remplacée par 2 vrais plans Pexels (6760593 amuse-bouches sur une table, 6979562 plateau d'antipasti),
     /site/v/italien/bella-italia.mp4 ; le fond vidéo de la page (fond-italien) n'est pas touché.
   - 3 nouveaux buffets en gamme autour de lui : Trattoria romaine (entrée de gamme), Festa Toscana (haut de gamme),
     Nuit à Venise (Excellence). Minimum 10 personnes, photo de BUFFET en tête, jamais une pièce à l'unité.
   - 10 entrées, 8 plats et 5 desserts italiens à l'unité, minimum 5 (quantité de départ = le minimum).
   Produits choisis pour être achetés chez les grossistes habituels de Magnolia. Prix de vente : un peu au-dessus du marché
   des traiteurs d'Île-de-France. Prix d'achat et fournisseurs : JAMAIS ici (dépôt public) ; ils sont dans le tableau remis
   à Jean-Luc, à importer dans Back-office > Prix d'achat (#/achats).
   Photos : Pexels (licence libre), sources dans data/credits-photos-italien-buffets.md.
   Créé une fois (_migr/italienBuffets1) ; tout reste modifiable dans Catalogue > Saveurs du monde > Buffet italien. */

const SOUS = 'buffet-italien', MIN = 10, VEG = 'traiteur-vegetarien-vegan';
const P = '/site/c/italien-buffets/';
const MIGR = '_migr/italienBuffets1';

const opt = (id, label, photos = []) => ({ id, label, supCents: 0, coutCents: null, min: null, supDevis: false, photos });
const compris = (id, titre, items) => ({ id, titre, max: null, exact: false, facultatif: false, compris: true, options: items.map((l, i) => opt(id + (i + 1), l)) });
/* une part par personne, à répartir entre les choix, 5 minimum par choix (comme les buffets antillais) */
const parPers = (id, titre, singulier, options, extra = {}) => ({
  id, titre, singulier, max: options.length, exact: false, parPersonne: null, minParVariete: 5, uniteQuantite: null, aide: null,
  facultatif: false, variantes: null, mode: 'quantites', horsPortee: false, resume: null, supDevis: false, options, ...extra,
});
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const REGLES = { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: true, notePrix: null };
const SERVICE = { note: null, apres: 'Le personnel de service et le pack traiteur ne sont pas compris et sont à prévoir en supplément.', items: [], titre: 'Pour votre réception', paragraphes: [] };

/* ---------- produits à l'unité ---------- */
/* [slug, rangement, titre, unite, contenuPortion, prix TTC en centimes, photo, extrait, allergènes, régime] */
const UNITE = [
  /* entrées */
  ['burrata-cremeuse-tomates-cerises-pesto', 'entrees', 'Burrata crémeuse, tomates cerises et pesto', 'portion', '1 burrata de 125 g', 690, 'burrata',
    'Une burrata entière de 125 g au cœur coulant de crème, posée sur des tomates cerises et un filet de pesto au basilic.', ['Lait', 'Fruits à coque'], 'vegetarien'],
  ['mini-arancini-tomate-mozzarella', 'entrees', 'Mini arancini tomate, cœur mozzarella', 'pièce', '18 g', 120, 'arancini',
    'Petites bouchées croustillantes de risotto à la tomate, au cœur fondant de mozzarella : l’apéritif sicilien par excellence.', ['Gluten', 'Lait', 'Œufs'], 'vegetarien'],
  ['brochette-tomate-confite-mozzarella', 'entrees', 'Brochette tomate confite et mozzarella', 'pièce', null, 150, 'brochettes-caprese',
    'Quartiers de tomate confite et billes de mozzarella marinés à l’huile d’olive et aux herbes : l’Italie en une bouchée.', ['Lait'], 'vegetarien'],
  ['trio-de-focaccia', 'entrees', 'Trio de focaccia', 'portion', '3 bouchées', 320, 'focaccia',
    'Trois cubes de focaccia moelleuse au fromage frais, garnis d’olive noire, de poivron et de tomate séchée.', ['Gluten', 'Lait'], 'vegetarien'],
  ['carpaccio-de-boeuf-charolais-parmesan', 'entrees', 'Carpaccio de bœuf charolais, roquette et parmesan', 'portion', '70 g', 790, 'carpaccio',
    'Fines tranches de bœuf charolais en rosace, roquette, copeaux de parmesan et huile d’olive vierge extra.', ['Lait'], ''],
  ['vitello-tonnato', 'entrees', 'Vitello tonnato', 'portion', '100 g', 750, 'vitello-tonnato',
    'Le grand classique du Piémont : rôti de veau finement tranché, nappé d’une sauce onctueuse au thon et aux câpres.', ['Poissons', 'Œufs', 'Moutarde'], ''],
  ['assiette-de-charcuterie-italienne', 'entrees', 'Assiette de charcuterie italienne', 'portion', '80 g', 690, 'charcuterie-italienne',
    'Jambon cru italien affiné, coppa, mortadelle de Bologne à la pistache et bresaola, avec gressins et olives.', ['Gluten', 'Fruits à coque'], ''],
  ['gressins-jambon-italien', 'entrees', 'Gressins enroulés de jambon italien', 'pièce', null, 160, 'gressins-parme',
    'Gressins croustillants à l’huile d’olive, enroulés d’une fine tranche de jambon cru italien.', ['Gluten'], ''],
  ['legumes-grilles-a-l-italienne', 'entrees', 'Légumes grillés à l’italienne', 'portion', '120 g', 450, 'legumes-grilles',
    'Poivrons, artichauts et courgettes grillés, marinés à l’huile d’olive, à l’ail et aux herbes.', [], 'vegan'],
  ['caprese-mozzarella-di-bufala', 'entrees', 'Caprese à la mozzarella di bufala', 'portion', null, 490, 'caprese-bufala',
    'Mozzarella di bufala, tomates mûres, basilic frais et huile d’olive : la salade tricolore de Capri.', ['Lait'], 'vegetarien'],
  /* plats */
  ['lasagnes-bolognaises-boeuf-francais', 'plats', 'Lasagnes bolognaises au bœuf français', 'portion', '250 g', 890, 'lasagnes-bolognaise',
    'Cinq couches de pâtes et de sauce bolognaise au bœuf français, gratinées à la béchamel.', ['Gluten', 'Lait', 'Œufs', 'Céleri'], ''],
  ['lasagnes-ricotta-epinards', 'plats', 'Lasagnes ricotta et épinards', 'portion', '250 g', 850, 'lasagnes-ricotta-epinards',
    'Lasagnes végétariennes : ricotta crémeuse et épinards relevés de fromage, gratinées au four.', ['Gluten', 'Lait', 'Œufs'], 'vegetarien'],
  ['cannelloni-a-la-bolognaise', 'plats', 'Cannelloni à la bolognaise', 'portion', '2 cannelloni', 850, 'cannelloni',
    'Cannelloni farcis de bœuf cuisiné, nappés de coulis de tomate et gratinés à la béchamel.', ['Gluten', 'Lait', 'Œufs', 'Céleri'], ''],
  ['escalope-de-veau-milanaise', 'plats', 'Escalope de veau à la milanaise', 'pièce', '190 g', 1390, 'escalope-milanaise',
    'Fine escalope de veau panée et dorée, servie avec un quartier de citron.', ['Gluten', 'Œufs'], ''],
  ['osso-buco-a-la-milanaise', 'plats', 'Osso buco à la milanaise', 'portion', '1 jarret de veau d’environ 200 g', 1690, 'osso-buco',
    'Jarret de veau mijoté longuement à la tomate, au vin blanc et aux légumes, relevé de gremolata (citron, ail, persil).', ['Céleri', 'Sulfites'], ''],
  ['gnocchi-creme-de-parmesan', 'plats', 'Gnocchi de pomme de terre, crème de parmesan', 'portion', '250 g', 850, 'gnocchi-parmesan',
    'Gnocchi de pomme de terre dorés, nappés d’une crème au parmesan.', ['Gluten', 'Lait', 'Œufs'], 'vegetarien'],
  ['risotto-cremeux-aux-champignons', 'plats', 'Risotto crémeux aux champignons', 'portion', '250 g', 890, 'risotto-champignons',
    'Riz cuisiné à l’italienne avec des champignons de Paris, du parmesan et un trait de crème.', ['Lait', 'Céleri'], 'vegetarien'],
  ['mezzelune-cepes-et-truffe', 'plats', 'Mezzelune cèpes et truffe, crème de parmesan', 'portion', '200 g', 1290, 'mezzelune-cepes',
    'Pâtes fraîches en demi-lune farcies aux cèpes et à la truffe, servies avec une crème au parmesan.', ['Gluten', 'Lait', 'Œufs'], 'vegetarien'],
  /* desserts */
  ['tiramisu-en-coupelle', 'desserts', 'Tiramisu en coupelle', 'pièce', '70 g', 450, 'tiramisu-coupelle',
    'Biscuits imbibés de café, crème au mascarpone et cacao : le tiramisu individuel, prêt à déguster.', ['Gluten', 'Lait', 'Œufs'], 'vegetarien'],
  ['tiramisu-aux-biscuits-savoiardi', 'desserts', 'Tiramisu aux biscuits savoiardi', 'portion', '1 part', 490, 'tiramisu-part',
    'Deux couches de biscuits savoiardi imbibés de café et une crème légère au mascarpone, saupoudrée de cacao.', ['Gluten', 'Lait', 'Œufs'], 'vegetarien'],
  ['panna-cotta-coulis-fruits-rouges', 'desserts', 'Panna cotta vanille, coulis de fruits rouges', 'pièce', '1 verrine', 420, 'panna-cotta',
    'Crème cuite à la vanille, douce et tremblotante, avec un coulis de fruits rouges.', ['Lait'], 'vegetarien'],
  ['tartelette-meringuee-citron-de-sicile', 'desserts', 'Tartelette meringuée au citron de Sicile', 'pièce', '103 g', 490, 'tartelette-citron',
    'Pâte sucrée pur beurre, crème au citron jaune de Sicile et meringue dorée.', ['Gluten', 'Lait', 'Œufs'], 'vegetarien'],
  ['verrine-mascarpone-et-fraises', 'desserts', 'Verrine mascarpone et fraises', 'pièce', '1 verrine', 450, 'verrine-mascarpone',
    'Crème légère au mascarpone et fraises fraîches, en verrine.', ['Lait'], 'vegetarien'],
];

const ph = (k, alt) => [P + k + '.webp', alt];

/* ---------- les 3 nouveaux buffets ---------- */
const FORMULES = [
  {
    slug: 'buffet-italien-trattoria-romaine', titre: 'Trattoria romaine — Entrée + plat + dessert', prixCents: 1990, rang: -0.5,
    extrait: 'Le buffet italien convivial : arancini, brochettes tomate-mozzarella et focaccia, puis lasagnes ou cannelloni, et un tiramisu pour finir.',
    photos: [ph('buffet-trattoria', 'Buffet d’amuse-bouches italiens : arancini, pizzas et gressins'), ph('arancini', 'Mini arancini'), ph('brochettes-caprese', 'Brochettes tomate et mozzarella'), ph('lasagnes-bolognaise', 'Lasagnes bolognaises'), ph('tiramisu-coupelle', 'Tiramisu en coupelle')],
    groupes: [
      compris('antipasti', 'Les antipasti (par personne)', ['2 mini arancini tomate et mozzarella', '2 brochettes tomate confite et mozzarella', '1 trio de focaccia']),
      parPers('plats', 'Votre plat', 'plat', [
        opt('lasagnes-bolognaises', 'Lasagnes bolognaises au bœuf français', [P + 'lasagnes-bolognaise.webp']),
        opt('lasagnes-ricotta', 'Lasagnes ricotta et épinards (végétarien)', [P + 'lasagnes-ricotta-epinards.webp']),
        opt('cannelloni', 'Cannelloni à la bolognaise', [P + 'cannelloni.webp']),
      ], { aide: '1 part de 250 g par personne, à répartir entre les plats choisis.' }),
      compris('dessert', 'Le dessert (par personne)', ['1 tiramisu en coupelle']),
    ],
    sections: [
      { note: null, apres: null, items: ['2 mini arancini tomate et mozzarella', '2 brochettes tomate confite et mozzarella', '1 trio de focaccia'], titre: 'Les antipasti', paragraphes: [] },
      { note: '1 part de 250 g par personne, à répartir entre les plats choisis.', apres: null, items: ['Lasagnes bolognaises au bœuf français', 'Lasagnes ricotta et épinards (végétarien)', 'Cannelloni à la bolognaise'], titre: 'Le plat', paragraphes: [] },
      { note: null, apres: null, items: ['Tiramisu en coupelle'], titre: 'Le dessert', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Repas d’équipe, anniversaire ou fête entre amis : un buffet généreux et sans chichis, que tout le monde aime.'] },
    ],
    infos: ['- **Antipasti** : 2 mini arancini, 2 brochettes tomate-mozzarella et 1 trio de focaccia par personne.', '- **Plat** : lasagnes bolognaises, lasagnes ricotta-épinards ou cannelloni, 1 part de 250 g par personne.', '- **Dessert** : 1 tiramisu en coupelle.'],
    allergenes: ['Gluten', 'Lait', 'Œufs', 'Céleri'],
  },
  {
    slug: 'buffet-italien-festa-toscana', titre: 'Festa Toscana — Antipasti + 2 plats au choix + dessert', prixCents: 3690, rang: 0.3,
    extrait: 'Le grand buffet toscan : charcuterie italienne, caprese di bufala, légumes grillés et focaccia, deux plats chauds au choix et un dessert.',
    photos: [ph('buffet-festa-toscana', 'Buffet d’antipasti italiens : poivrons farcis, légumes et spécialités'), ph('charcuterie-italienne', 'Charcuterie italienne et gressins'), ph('caprese-bufala', 'Caprese à la mozzarella di bufala'), ph('legumes-grilles', 'Légumes grillés'), ph('escalope-milanaise', 'Escalope de veau milanaise'), ph('risotto-champignons', 'Risotto aux champignons'), ph('tiramisu-part', 'Tiramisu')],
    groupes: [
      compris('antipasti', 'Les antipasti (par personne)', ['Assiette de charcuterie italienne (80 g)', 'Caprese à la mozzarella di bufala', 'Légumes grillés à l’italienne (120 g)', '1 trio de focaccia']),
      parPers('plats', 'Vos 2 plats', 'plat', [
        opt('escalope-milanaise', 'Escalope de veau à la milanaise', [P + 'escalope-milanaise.webp']),
        opt('risotto-champignons', 'Risotto crémeux aux champignons', [P + 'risotto-champignons.webp']),
        opt('gnocchi-parmesan', 'Gnocchi de pomme de terre, crème de parmesan', [P + 'gnocchi-parmesan.webp']),
        opt('lasagnes-bolognaises', 'Lasagnes bolognaises au bœuf français', [P + 'lasagnes-bolognaise.webp']),
        opt('lasagnes-ricotta', 'Lasagnes ricotta et épinards (végétarien)', [P + 'lasagnes-ricotta-epinards.webp']),
      ], { max: 2, aide: '2 plats au choix au maximum, 1 plat par personne au total.' }),
      parPers('desserts', 'Votre dessert', 'dessert', [
        opt('tiramisu', 'Tiramisu aux biscuits savoiardi', [P + 'tiramisu-part.webp']),
        opt('panna-cotta', 'Panna cotta vanille, coulis de fruits rouges', [P + 'panna-cotta.webp']),
      ], { aide: '1 dessert par personne, à répartir entre les desserts choisis.' }),
    ],
    sections: [
      { note: null, apres: 'Livré avec du pain.', items: ['Assiette de charcuterie italienne : jambon cru, coppa, mortadelle, bresaola (80 g)', 'Caprese à la mozzarella di bufala', 'Légumes grillés à l’italienne (120 g)', 'Trio de focaccia'], titre: 'Les antipasti', paragraphes: [] },
      { note: '2 plats au choix au maximum, 1 plat par personne au total.', apres: null, items: ['Escalope de veau à la milanaise', 'Risotto crémeux aux champignons', 'Gnocchi de pomme de terre, crème de parmesan', 'Lasagnes bolognaises au bœuf français', 'Lasagnes ricotta et épinards'], titre: 'Les plats', paragraphes: [] },
      { note: '1 dessert par personne.', apres: null, items: ['Tiramisu aux biscuits savoiardi', 'Panna cotta vanille, coulis de fruits rouges'], titre: 'Le dessert', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Séminaire, anniversaire ou fête de famille : la générosité d’une grande tablée toscane.'] },
    ],
    infos: ['- **Antipasti** : charcuterie italienne, caprese di bufala, légumes grillés et trio de focaccia par personne.', '- **Plats** : 2 au choix parmi escalope milanaise, risotto aux champignons, gnocchi au parmesan et lasagnes (bolognaise ou ricotta-épinards).', '- **Dessert** : tiramisu ou panna cotta.'],
    allergenes: ['Gluten', 'Lait', 'Œufs', 'Céleri', 'Fruits à coque'],
  },
  {
    slug: 'buffet-italien-nuit-a-venise', titre: 'Nuit à Venise — Excellence', prixCents: 4990, rang: 0.6,
    extrait: 'Notre buffet italien d’exception : carpaccio de bœuf charolais, burrata, vitello tonnato, osso buco ou mezzelune à la truffe, fromages italiens et deux desserts.',
    photos: [ph('buffet-nuit-venise', 'Buffet de réception élégant, fleuri et dressé'), ph('buffet-caprese', 'Buffet italien avec caprese et assiettes dressées'), ph('carpaccio', 'Carpaccio de bœuf, roquette et parmesan'), ph('burrata', 'Burrata crémeuse et tomates'), ph('osso-buco', 'Osso buco'), ph('mezzelune-cepes', 'Pâtes farcies aux cèpes'), ph('panna-cotta', 'Panna cotta aux fruits rouges')],
    groupes: [
      compris('entrees', 'Les entrées (par personne)', ['Carpaccio de bœuf charolais, roquette et parmesan (70 g)', '½ burrata crémeuse, tomates cerises et pesto', 'Vitello tonnato (70 g)', '2 gressins enroulés de jambon italien']),
      parPers('plats', 'Vos plats nobles', 'plat', [
        opt('osso-buco', 'Osso buco à la milanaise', [P + 'osso-buco.webp']),
        opt('escalope-milanaise', 'Escalope de veau à la milanaise', [P + 'escalope-milanaise.webp']),
        opt('mezzelune', 'Mezzelune cèpes et truffe, crème de parmesan (végétarien)', [P + 'mezzelune-cepes.webp']),
      ], { max: 2, aide: '2 plats au choix au maximum, 1 plat par personne au total, sans supplément.' }),
      compris('suite', 'Accompagnement, fromages et desserts (par personne)', ['Risotto crémeux aux champignons', 'Parmigiano Reggiano et gorgonzola AOP', 'Tiramisu en coupelle', 'Panna cotta vanille, coulis de fruits rouges']),
    ],
    sections: [
      { note: null, apres: 'Livré avec du pain.', items: ['Carpaccio de bœuf charolais, roquette et parmesan', '½ burrata crémeuse, tomates cerises et pesto', 'Vitello tonnato', '2 gressins enroulés de jambon italien'], titre: 'Les entrées', paragraphes: [] },
      { note: '2 plats au choix au maximum, 1 plat par personne au total, sans supplément.', apres: null, items: ['Osso buco à la milanaise', 'Escalope de veau à la milanaise', 'Mezzelune cèpes et truffe, crème de parmesan'], titre: 'Les plats nobles', paragraphes: [] },
      { note: null, apres: null, items: ['Risotto crémeux aux champignons'], titre: 'L’accompagnement', paragraphes: [] },
      { note: null, apres: null, items: ['Parmigiano Reggiano', 'Gorgonzola AOP'], titre: 'Les fromages italiens', paragraphes: [] },
      { note: 'Deux desserts par personne.', apres: null, items: ['Tiramisu en coupelle', 'Panna cotta vanille, coulis de fruits rouges'], titre: 'Les desserts', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Mariage, soirée de gala ou dîner de direction : le meilleur de l’Italie pour une réception qui marque les esprits.'] },
    ],
    infos: ['- **Entrées** : carpaccio de bœuf charolais, ½ burrata, vitello tonnato et 2 gressins au jambon italien par personne.', '- **Plats nobles** : 2 au choix parmi osso buco, escalope de veau milanaise et mezzelune cèpes-truffe, sans supplément, avec un risotto crémeux.', '- **Fromages** : Parmigiano Reggiano et gorgonzola AOP.', '- **Desserts** : tiramisu et panna cotta.'],
    allergenes: ['Gluten', 'Lait', 'Œufs', 'Poissons', 'Céleri', 'Moutarde', 'Sulfites', 'Fruits à coque'],
  },
];

const sousPhoto = f => [f.extrait, '', '**CE QUI EST COMPRIS**', ...f.infos, '', '**INFOS CLÉS**', `- **Tarif** : ${eur(f.prixCents)} TTC par personne, ${MIN} personnes minimum.`, '- **En option** : personnel de service, pack traiteur (vaisselle et serviettes) et livraison.'];

const ficheFormule = (f, ordre, now) => ({
  id: f.slug, slug: f.slug, rubrique: 'saveurs-du-monde', autresRubriques: [], sous: SOUS, autresSous: [], rangement: 'buffets',
  titre: f.titre, prixCents: f.prixCents, coutCents: null, prixTexte: null, unite: 'personne', min: MIN, minimumTexte: `Minimum : ${MIN} personnes`,
  extrait: f.extrait, description: [f.extrait], sousPhoto: sousPhoto(f), sousPhotoAuto: false, seoTitre: '', seoDescription: '',
  photos: f.photos.map(([src, alt]) => ({ src, alt })), photoBuffet: f.photos[0][0], video: null, sansVideo: true,
  groupes: f.groupes, variantes: [], sections: f.sections, details: [], propositions: [],
  regles: { ...REGLES }, ordre, statut: 'visible', maison: true, tva: 10,
  allergenes: f.allergenes, allergenesAuto: false, regime: '', aCompleter: false, creeLe: now, createdAt: now, updatedAt: now,
});

const ficheUnite = ([slug, rangement, titre, unite, contenu, prixCents, photo, extrait, allergenes, regime], ordre, now) => ({
  id: slug, slug, rubrique: 'saveurs-du-monde', autresRubriques: regime ? [VEG] : [], sous: SOUS, autresSous: [], rangement,
  ...(regime ? { rangements: { [VEG]: 'veg-italien' } } : {}),
  titre, prixCents, coutCents: null, prixTexte: null, unite, min: 5, minimumTexte: `Minimum : 5 ${unite === 'pièce' ? 'pièces' : 'portions'}`,
  ...(contenu ? { contenuPortion: contenu } : {}),
  extrait, description: [extrait], sousPhoto: '', sousPhotoAuto: false, seoTitre: '', seoDescription: '',
  photos: [{ src: P + photo + '.webp', alt: titre }], video: null, groupes: [], variantes: [], sections: [], details: [], propositions: [],
  regles: { personnel: 'service', packs: true }, ordre, statut: 'visible', maison: true, tva: 10,
  allergenes, allergenesAuto: false, regime: regime || '', aCompleter: false, createdAt: now, updatedAt: now,
});

const DOLCE = 'buffet-italien-entree-plat-dessert';
const DOLCE_TITRE = 'Bella Italia — Entrée + plat + dessert';
const DOLCE_VIDEO = { src: '/site/v/italien/bella-italia.mp4', poster: '/site/v/italien/bella-italia.jpg' };

async function enrichirBuffetItalien(store, { log = console } = {}) {
  if (await store.get(MIGR)) return false;
  const now = new Date().toISOString();
  const SEO = require('./seo');
  const seo = p => { SEO.remplirProduit(p, { extraitsCommuns: new Set() }); return p; };
  /* 1. Bella Italia : nouveau nom (textes Google automatiques refaits, un texte tapé à la main est gardé) + vraie vidéo */
  const dv = await store.get('produits/' + DOLCE);
  const base = Number.isFinite(dv?.ordre) ? dv.ordre : 26;
  if (dv) {
    const q = { ...dv, titre: DOLCE_TITRE, video: { ...DOLCE_VIDEO }, sansVideo: false, updatedAt: now };
    const a = dv.seoAuto || {};
    const tAuto = !dv.seoTitre || dv.seoTitre === a.titre, dAuto = !dv.seoDescription || dv.seoDescription === a.description;
    if (tAuto) q.seoTitre = ''; if (dAuto) q.seoDescription = '';
    if (tAuto || dAuto) { delete q.seoAuto; seo(q); }
    await store.set('produits/' + DOLCE, q);
  }
  /* 2. les 3 buffets, rangés du moins cher au plus cher autour de Bella Italia */
  let n = 0;
  for (const f of FORMULES) {
    if (await store.get('produits/' + f.slug)) continue;
    await store.set('produits/' + f.slug, seo(ficheFormule(f, base + f.rang, now))); n++;
  }
  /* 3. les produits à l'unité, à la suite du catalogue */
  const tous = (await store.list('produits')).map(d => d.data).filter(Boolean);
  let ordre = Math.max(0, ...tous.map(p => Number.isFinite(p.ordre) ? p.ordre : 0)) + 1, u = 0;
  for (const l of UNITE) {
    if (await store.get('produits/' + l[0])) continue;
    await store.set('produits/' + l[0], seo(ficheUnite(l, ordre++, now))); u++;
  }
  await store.set(MIGR, { at: now, buffets: n, unite: u });
  log.log?.(`[demarrage] Buffet italien : « Bella Italia », ${n} buffets et ${u} produits à l'unité ajoutés`);
  return true;
}

module.exports = { enrichirBuffetItalien, FORMULES, UNITE, DOLCE, DOLCE_TITRE, DOLCE_VIDEO, MIN };
