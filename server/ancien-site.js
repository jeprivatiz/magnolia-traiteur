'use strict';
/* Anciennes adresses du site WordPress magnoliatraiteur.fr (Jean-Luc, 2026-12-10 : bascule du domaine sans perdre le référencement).
   Liste lue le 2026-12-10 dans les sitemaps Yoast de l'ancien site (pages, lieux, entreprises, témoignages, localisations,
   événements, critères) et dans son API WordPress. Chaque ancienne adresse renvoie (301) vers la page équivalente du nouveau site.
   N'agit QUE sur une adresse qui n'existe pas sur le nouveau site (juste avant la page « introuvable ») : sans effet sur les
   pages existantes, et déjà prêt pour le jour de la bascule. Les redirections tapées au back-office (Photos & textes >
   Redirections) passent avant celles-ci. Tableau pour Jean-Luc : /mnt/project-files/bascule/anciennes-adresses.xlsx. */

/* page de l'ancien site → page du nouveau site ; [cible, 'sans'] = pas d'équivalent exact, on mène à la page la plus proche */
const PAGES = {
  '/feedback': '/temoignages',
  '/soumettre-un-lieu': ['/contact', 'sans'],
  '/co-production-magnolia': '/boissons/champagne-andre-diligent',
  '/recuperation-de-vos-courses': ['/indispensables', 'sans'],
  '/materiel-sono': '/musique-animations/ambiance-lumiere-et-sonorisation',
  '/location-pack-sono': '/musique-animations/ambiance-lumiere-et-sonorisation',
  '/table-de-mixage': '/musique-animations/ambiance-lumiere-et-sonorisation',
  '/location-table-de-mixage-reelop': '/musique-animations/ambiance-lumiere-et-sonorisation',
  '/location-bose-s1': '/musique-animations/enceinte-bose-s1-pro',
  '/location-bose-l1': '/musique-animations/enceinte-bose-l1-pro',
  '/demande-de-devis': '/contact',
  '/demande-de-devis-pour-un-traiteur': '/contact',
  '/choisissez-votre-type-de-devis': '/contact',
  '/message-envoye': '/contact',
  '/demande-de-devis-pour-un-dj-pro': '/musique-animations/dj-forfait-4-heures',
  '/un-dj': '/musique-animations/dj-forfait-4-heures',
  '/trombi-dj-magnolia': '/musique-animations/dj-forfait-4-heures',
  '/pack-premium-tout-compris': '/musique-animations/dj-forfait-4-heures',
  '/location-par-led-ghost': '/musique-animations/jeux-de-lumiere',
  '/location-machine-a-fumee': '/musique-animations/jeux-de-lumiere',
  '/location-barre-a-leds': '/musique-animations/jeux-de-lumiere',
  '/location-pack-jeux-de-lumieres': '/musique-animations/jeux-de-lumiere',
  '/pack-son-et-lumieres': '/musique-animations/jeux-de-lumiere',
  '/guirlandes-lumineuses-led': '/musique-animations/mise-en-lumiere-du-lieu',
  '/sol-lumineux-disco': ['/musique-animations/jeux-de-lumiere', 'sans'],
  '/les-bonbonnieres-magnolia': '/douceurs/plateau-de-bonbons',
  '/le-mini-bar-a-bonbons': '/douceurs/mini-bar-a-bonbons-sur-presentoir',
  '/animation-candy-bar-fontaine-chocolat': '/douceurs/candy-bar-a-la-location',
  '/demande-de-devis-tente-de-reception': '/mobilier-a-la-location/tente-de-reception-4-4-m',
  '/tentes-de-reception-transparentes': '/mobilier-a-la-location/tente-de-reception-4-4-m',
  '/tentes-de-reception-blanches': '/mobilier-a-la-location/tente-de-reception-4-4-m',
  '/accessoires-pour-tentes-de-reception': '/mobilier-a-la-location/tente-de-reception-4-4-m',
  '/eclairage-pour-tentes-de-reception': '/mobilier-a-la-location/tente-de-reception-4-4-m',
  '/plancher-et-moquette-pour-tentes-de-reception': '/mobilier-a-la-location/tente-de-reception-4-4-m',
  '/musiciens-de-jazz': '/musique-animations/jazz-trio',
  '/magicien': '/musique-animations/magicien-1-h-30',
  '/liseuse-de-bonne-aventure': '/musique-animations/diseuse-de-bonne-aventure-1-heure',
  '/animation-caricaturiste': '/musique-animations/caricaturiste-1-h-30',
  '/contortionniste': '/musique-animations/contorsionniste-2-4-min',
  '/duo-guitariste': '/musique-animations/duo-guitare-voix-2-45-min',
  '/flaming-soul-duo-chant-et-guitare': '/musique-animations/duo-flaming-soul',
  '/pianiste-magnolia': '/musique-animations/pianiste',
  '/saxophoniste-magnolia': '/musique-animations/saxophoniste-2-heures',
  '/chanteur': '/musique-animations/chanteurs-et-chanteuses',
  '/blind-test': '/musique-animations/blind-test',
  '/soiree-casino': '/musique-animations/casino',
  '/animation-karaoke': '/musique-animations/karaoke',
  '/animation-enfant': '/musique-animations/animations-pour-enfants',
  '/location-animations': '/musique-animations',
  '/location-jeux': '/musique-animations',
  '/une-soiree-de-reve': ['/musique-animations', 'sans'],
  '/photobooth-miroir': '/musique-animations/photobooth-borne-photo-avec-impressions',
  '/location-photobooth': '/musique-animations/photobooth-borne-photo-avec-impressions',
  '/lalbum-photos-de-votre-evenement': ['/musique-animations/photobooth-borne-photo-avec-impressions', 'sans'],
  '/video-booth-360': '/musique-animations/videobooth-a-360',
  '/livre-d-or-audio': '/musique-animations/livre-d-or-audio-telephone-a-messages',
  '/location-video-projecteur': '/musique-animations/videoprojecteur-xgimi',
  '/diaporama-photo-projete': '/musique-animations/ecran-videoprojecteur',
  '/conditions-de-location': '/cgv',
  '/bar-a-cocktails': '/boissons/bar-a-cocktails-4-h-au-cocktail',
  '/bar-a-cocktails-a-volonte': '/boissons/bar-a-cocktails-4-h-au-cocktail',
  '/bar-a-cocktails-a-l-unite': '/boissons/bar-a-cocktails-4-h-au-cocktail',
  '/bar-a-shots': '/boissons/bar-a-shots-a-volonte-1-h-30',
  '/sangria': '/boissons/sangria-maison-au-litre',
  '/open-bar-alcool-fort': '/boissons/open-bar-alcools-forts-a-volonte-5-h',
  '/open-bar-vins-et-champagnes': '/boissons/open-bar-vins-et-champagnes',
  '/champagne-andre-diligent': '/boissons/champagne-andre-diligent',
  '/sos-champagne': '/boissons/champagne-andre-diligent',
  '/pack-moet-et-chandon': ['/boissons', 'sans'],
  '/soupe-champenoise': ['/boissons', 'sans'],
  '/animation-oenologie': ['/boissons', 'sans'],
  '/la-cave-de-magnolia': '/boissons',
  '/nos-boissons-sans-alcool': '/boissons',
  '/bordeaux-videau': '/boissons/jean-degaves-bordeaux-aop-rouge',
  '/chateau-la-gordonne': '/boissons/chateau-la-gordonne-verite-du-terroir',
  '/cuvee-constance': ['/boissons', 'sans'],
  '/vin-rose-cote-de-provence': '/boissons/rose-saint-tropez-cotes-de-provence',
  '/vin-roses-de-camargue': ['/boissons', 'sans'],
  '/vin-de-bourgogne-maranges-1er-cru': '/boissons/nuiton-beaunoy-hautes-cotes-de-beaune-grande-cuvee-rouge',
  '/vin-de-bourgogne-2': '/boissons/nuiton-beaunoy-hautes-cotes-de-beaune-grande-cuvee-rouge',
  '/vin-blanc-chardonnay': '/boissons/jean-des-valanges-chardonnay-blanc',
  '/vin-blanc-chablis-1er-cru': '/boissons/demi-bouteille-vin-blanc-37-5-cl',
  '/les-glacons-magnolia': '/boissons/livraison-de-glacons-sac-de-20-kg',
  '/tireuses-a-biere-et-futs': '/mobilier-a-la-location/notre-tireuse-a-bieres',
  '/louer-votre-lieu': '/lieux',
  '/location-mobilier': '/mobilier-a-la-location',
  '/location-de-materiel': '/mobilier-a-la-location',
  '/location-de-materiel-divers': '/mobilier-a-la-location',
  '/location-de-materiel-et-options-diverses-page-daccueil': '/mobilier-a-la-location',
  '/location-coup-de-coeur': '/boutique',
  '/sac-isotherme': '/mobilier-a-la-location/sac-isotherme-magnolia-6-plateaux',
  '/auto-cuiseur-a-riz': '/mobilier-a-la-location/cuiseur-a-riz-professionnel',
  '/etuve-chauffante': '/mobilier-a-la-location/etuve-chauffante-ventilee-10-niveaux',
  '/four-a-pizza': '/mobilier-a-la-location/four-a-pizza',
  '/bain-marie-chafing-dish': '/indispensables/bain-marie-chafing-dish-premier-modele',
  '/plaids': ['/mobilier-a-la-location', 'sans'],
  '/pack-portant-et-cintres': ['/mobilier-a-la-location', 'sans'],
  '/caisse-de-transport-traiteur': ['/mobilier-a-la-location', 'sans'],
  '/plaque-a-induction': ['/mobilier-a-la-location', 'sans'],
  '/location-four-air-fryer': ['/mobilier-a-la-location', 'sans'],
  '/pack-traiteur': '/indispensables/grand-pack-traiteur-vaisselle-en-dur',
  '/location-verrerie-et-vaisselle': '/indispensables/vaisselle-complete',
  '/virginie-decoratrice': '/indispensables/decoration',
  '/decoration-florale': '/indispensables/decoration',
  '/pack-decoration-antillaise': '/indispensables/decoration',
  '/location-personnel-de-service': '/personnel',
  '/service-palace': '/personnel',
  '/chauffeur-prive': '/personnel/chauffeur-prive-berlines-et-vans',
  '/service-de-cars': '/personnel/chauffeur-prive-berlines-et-vans',
  '/location-de-voitures-anciennes': ['/personnel/chauffeur-prive-berlines-et-vans', 'sans'],
  '/frais-de-livraison': '/zone-de-livraison',
  '/tout-pour-feter-votre-un-anniversaire': '/anniversaire',
  '/organiser-votre-anniversaire': '/anniversaire',
  '/toutes-nos-offres-traiteur': '/boutique',
  '/traiteur': '/cocktails-buffets/grand-cocktail-magnolia',
  '/cocktail-magnolia-pour-100-pax': '/cocktails-buffets',
  '/cocktail-prestige-magnolia': '/cocktails-buffets',
  '/petit-cocktail-magnolia-18-pieces-traiteur': '/cocktails-buffets/petit-cocktail-magnolia-18-pieces-salees-et-sucrees',
  '/petit-cocktail-festif-13-pieces': '/cocktails-buffets/petit-cocktail-festif',
  '/cocktail-aperitif-sucre-sale-7-pieces': '/cocktails-buffets/petit-cocktail-aperitif',
  '/cocktail-premium': '/cocktails-buffets/cocktail-premium-magnolia',
  '/buffet-tradition': '/cocktails-buffets/buffet-des-traditions',
  '/street-food': '/cocktails-buffets/cocktail-street-food',
  '/food-truck': '/cocktails-buffets/cocktail-street-food',
  '/grand-cocktail-vegetarien': '/traiteur-vegetarien-vegan/grand-cocktail-dinatoire-vegetarien-sale-et-sucre',
  '/petit-cocktail-cocktail-vegetarien': '/traiteur-vegetarien-vegan/petit-cocktail-vegetarien-14-pieces-salees',
  '/buffet-vegetarien': '/traiteur-vegetarien-vegan/buffet-vegetarien',
  '/buffet-vegan': '/traiteur-vegetarien-vegan',
  '/plateaux-vegan': '/traiteur-vegetarien-vegan',
  '/repas-assis-magnolia': '/carte-magnolia',
  '/chefs-a-domicile': '/carte-magnolia/repas-servi-a-table-elabore-par-le-chef',
  '/menu-enfant': '/carte-magnolia/menu-enfant-3-a-12-ans',
  '/accueil-petit-dejeuner-magnolia': '/petits-dejeuners',
  '/bar-a-pates': '/animations-salees/bar-a-pates',
  '/bar-a-huitres': '/animations-salees/bar-a-huitres',
  '/bar-a-saumon-fume': '/animations-salees/bar-a-saumon-fume',
  '/bar-a-foie-gras': '/animations-salees/bar-a-foie-gras',
  '/animation-barbecue': '/animations-salees/animation-barbecue',
  '/atelier-ti-punch': '/animations-salees/animation-ti-punch-acras-et-boudins',
  '/un-pizzaiolo-a-domicile': '/animations-salees/pizzaiolo-a-domicile',
  '/stand-show': '/animations-salees/stand-show-a-volonte-pieces-chaudes',
  '/stand-a-toute-vapeur': '/animations-salees/stand-show-a-volonte-pieces-chaudes',
  '/machine-a-churros': '/douceurs/stand-de-churros',
  '/animation-barbe-a-papa': '/douceurs/animation-barbe-a-papa-a-volonte',
  '/sorbetiere': '/douceurs/sorbetiere-a-l-ancienne-location-seule',
  '/sorbetiere-electrique': '/douceurs/sorbetiere-a-l-ancienne-location-seule',
  '/recette-du-sorbet-au-coco': '/douceurs/animation-sorbet-coco-a-l-antillaise',
  '/animation-sinobol': ['/douceurs', 'sans'],
  '/nos-petits-fours-sucres': '/douceurs/petits-fours-sucres',
  '/nos-corbeilles-de-fruits': '/douceurs/corbeille-fruits-de-saison',
  '/nos-salades-de-fruits': '/saveurs-du-monde/salade-de-fruits-exotiques',
  '/les-pieces-montees-de-magnolia': '/douceurs',
  '/les-weeding-cakes-magnolia': '/douceurs',
  '/nos-gateaux': '/douceurs',
  '/la-galette-des-rois': ['/douceurs', 'sans'],
  '/assortiment-patisseries-orientales': '/saveurs-du-monde/plateau-de-patisseries-orientales-10-pieces',
  '/les-coffrets-magnolia': '/coffrets-plateaux',
  '/animation-fan-zone-coffrets-gourmands': '/coffrets-plateaux',
  '/plateau-de-fromages': '/coffrets-plateaux/plateau-de-fromages',
  '/plateau-de-charcuterie': '/coffrets-plateaux/plateau-de-charcuteries',
  '/plateau-de-mini-wraps': '/coffrets-plateaux/plateau-de-48-mini-wraps',
  '/plateau-de-mini-club-sandwich': '/coffrets-plateaux/plateau-de-80-mini-clubs',
  '/plateau-de-mini-burggers': '/coffrets-plateaux/plateau-de-20-mini-cheeseburgers',
  '/fruits-de-mer': '/grand-large',
  '/plateaux-de-sushis': '/saveurs-du-monde/specialites-japonaises',
  '/specialites-antillaises': '/saveurs-du-monde/buffet-antillais',
  '/traiteur-antillais-2': '/saveurs-du-monde/buffet-antillais',
  '/traiteur-chinois': '/saveurs-du-monde/buffet-chinois',
  '/buffet-saveur-asie': '/saveurs-du-monde/buffet-chinois',
  '/traiteur-indien': '/saveurs-du-monde/buffet-indien',
  '/traiteur-libanais': '/saveurs-du-monde/buffet-libanais',
  '/traiteur-libanais-2': '/saveurs-du-monde/buffet-libanais',
  '/buffet-africain': '/saveurs-du-monde/buffet-africain',
  '/buffet-italien': '/saveurs-du-monde/buffet-italien',
  '/couscous-party': '/saveurs-du-monde/couscous-party',
  '/paella-party-2': '/saveurs-du-monde/paella-party',
  '/buffet-russe': ['/saveurs-du-monde', 'sans'],
  '/des-insectes': ['/', 'sans'],
  /* pages-lieux de l'ancien site (hors /lieu/) */
  '/la-peniche-croisiere-de-bercy': '/lieux/peniche-croisiere-de-bercy',
  '/la-petite-peniche-du-92': '/lieux/la-petite-peniche-du-92-asnieres',
  '/la-peniche-serenite': '/lieux/la-peniche-serenite',
  '/le-loft-montmartre': '/lieux/le-loft-montmartre',
  '/le-loft-de-tito': '/lieux/le-loft-de-tito',
  '/lappartement-des-champs-elysees': '/lieux/lappartement-des-champs-elysees-et-sa-terrasse-2',
  '/le-boreas': '/lieux/boreas',
  '/boreas-test': '/lieux/boreas',
  '/peniche-notre-dame-de-paris': '/lieux/peniche-notre-dame-de-paris',
  /* anciennes pages d'accueil et pages internes (essais, présentation d'un outil) : vers l'accueil */
  '/accueil-3': '/', '/accueil-new-site': '/',
  '/un-chatbot-pour-l-evenementiel': ['/', 'interne'], '/un-chatbot-pour-l-evenementiel-2': ['/', 'interne'],
  '/tarif-tableau-comparatif': ['/', 'interne'],
  '/presentation-de-notre-solution-ia': ['/', 'interne'], '/presentation-de-notre-solution-ia-2': ['/', 'interne'],
  '/presentation-de-notre-solution-ia-3': ['/', 'interne'], '/presentation-de-notre-solution-ia-4': ['/', 'interne'],
  '/presentation-de-notre-solution-ia-5': ['/', 'interne'], '/presentation-de-notre-solution-ia-6': ['/', 'interne'],
  '/presentation-de-notre-solution-ia-notre-tarif': ['/', 'interne'],
  '/presentation-de-notre-solution-ia-devis-client-1': ['/', 'interne'], '/presentation-de-notre-solution-ia-devis-client-2': ['/', 'interne'],
};

/* filtres de lieux de l'ancien site → recherche de la page Lieux */
const LOCALISATIONS = { '1-paris': '75', 'hauts-de-seine-92': '92', 'yvelines-78': '78', 'val-de-marne-94': '94', 'seine-saint-denis-93': '93' };
const EVENEMENTS = {
  'after-work': 'After-work', anniversaire: 'Anniversaire', bapteme: 'Baptême', 'bat-bar-mitzvah': 'Bar/Bat Mitzvah', conference: 'Conférence',
  'fete-dentreprise': 'Fête d’entreprise', fiancailles: 'Fiançailles', mariage: 'Mariage', pacs: 'Pacs', 'pot-de-depart': 'Pot de départ',
  'presentation-de-produits': 'Présentation de produits', 'reception-entre-amis': 'Réception entre amis', 'remise-de-prix': 'Remise de prix',
  'repas-daffaires': 'Repas d’affaires', 'reunion-de-famille': 'Réunion de famille', 'reunions-professionnelles': 'Réunion professionnelle',
  seminaire: 'Séminaire', 'soiree-etudiante': 'Soirée étudiante', spectacle: 'Spectacle',
};

const cible = v => (Array.isArray(v) ? v[0] : v);

/* une fiche retirée ou renommée au back-office depuis : on mène à sa rubrique plutôt qu'à une page introuvable */
function verifiee(u, c) {
  const m = /^\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(u);
  if (!m || !c || !c.bySlug || m[1] === 'lieux') return u;
  const ru = (c.rubriques || []).find(r => r.slug === m[1]);
  if ((ru?.sous || []).some(x => x.slug === m[2] && x.statut !== 'masque')) return u;
  const pr = c.bySlug.get(m[2]);
  return pr && pr.statut !== 'masque' ? u : '/' + m[1];
}

/* adresse demandée (sans le domaine) → nouvelle adresse, ou null ; c = catalogue (pour savoir si un lieu existe) */
function cibleAncienSite(chemin, c) {
  let p;
  try { p = decodeURIComponent(String(chemin || '')); } catch { p = String(chemin || ''); }
  p = p.toLowerCase().replace(/\/+$/, '') || '/';
  if (PAGES[p]) return verifiee(cible(PAGES[p]), c);
  if (/^\/([a-z_-]+-)?sitemap(_index)?\d*\.xml$/.test(p)) return '/sitemap.xml'; /* plans du site Yoast déclarés dans Search Console */
  if (p === '/feed' || p === '/comments/feed') return '/blog';
  const [, a, b] = p.split('/');
  if (a === 'lieu') {
    const l = b && (c?.lieux || []).find(x => x.slug === b && x.statut !== 'masque');
    return l ? '/lieux/' + l.slug : '/lieux';
  }
  if (a === 'localisation') return LOCALISATIONS[b] ? '/lieux?loc=' + LOCALISATIONS[b] : '/lieux';
  if (a === 'evenement') return EVENEMENTS[b] ? '/lieux?ev=' + encodeURIComponent(EVENEMENTS[b]) : '/lieux';
  if (a === 'criteres' || a === 'category' || a === 'tag') return '/lieux';
  if (a === 'temoignage') return '/temoignages';
  if (a === 'entreprise' && b) return '/entreprises'; /* fiches « références clients » de l'ancien site */
  if (a === 'options') return '/boutique';
  /* domaines redirigés chez OVH (letraiteurantillais.fr, afro-antillais.fr…) : OVH recolle le chemin de l'ancienne page
     derrière l'adresse cible (…/buffet-antillais/contact) ; on ramène sur la page cible au lieu d'une page introuvable */
  const segs = p.split('/').filter(Boolean);
  if (segs.length > 2 && c) {
    const base = '/' + segs[0] + '/' + segs[1];
    if (verifiee(base, c) === base) return base;
  }
  return null;
}

module.exports = { cibleAncienSite, verifiee, PAGES, LOCALISATIONS, EVENEMENTS };
