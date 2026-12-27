'use strict';
/* Fiches produits allégées (Jean-Luc, 2026-12-27 : « retire les textes entre paiement 4 fois sans frais et quantité […] complète s'il y en a
   besoin sur la partie sous la photo », puis « oui, sur toutes les fiches du site »).
   - La page produit n'affiche plus le champ `description` à droite (server/views.js). Le champ reste enregistré tel quel : la recherche,
     les devis et l'IA s'en servent, et le remettre à droite suffit pour revenir en arrière.
   - Les informations utiles qu'il était seul à donner sont ajoutées UNE fois à la fin de la « Description sous la photo » (`sousPhoto`),
     relues à la main : ni prix (déjà en haut de la fiche), ni phrase déjà dite sous la photo. Ancien texte gardé dans _migr/fichesSansTexte. */

const ANIM = 'Non compris : l’animateur (39,90 € TTC de l’heure, 4 heures minimum) et la livraison du matériel.';
const DIX = 'Pour 8 à 10 personnes.';
const TB = 'Bouteille de 75 cl. Tire-bouchon non fourni : pensez à l’ajouter à votre sélection (rubrique Accessoires).';
const AMB = 'Livré à température ambiante avec le reste de votre commande.';
const MESSAGE = 'Pour y glisser un message personnalisé, indiquez-le dans vos souhaits.';

const AJOUTS = {
  /* corbeilles : seules les fleurs et la consigne du message manquaient sous la photo */
  'corbeille-prestige': [MESSAGE],
  'corbeille-gourmande': [MESSAGE],
  'corbeille-fruits-de-saison': ['La corbeille est décorée de jolies fleurs. ' + MESSAGE],
  'corbeille-exotique': ['La corbeille est décorée de jolies fleurs.'],
  /* coffrets et plateaux */
  ...Object.fromEntries(['le-coffret-antillais-saveurs-pays', 'coffret-italien-mamma-mia', 'coffret-libanais-du-chef-leon', 'coffret-chinois-aux-neuf-saveurs', 'coffret-crudites-bio-du-jardin',
    'coffret-fromages-de-nos-regions', 'coffret-fruits-frais', 'coffret-de-fruits-frais-pour-8-10-pers', 'coffret-antillais-pour-10-pers'].map(s => [s, [DIX]])),
  'plateau-de-48-mini-wraps': ['Les saveurs : chèvre et légumes du soleil, saumon fumé et ciboulette, poulet et poivrons, pastrami et moutarde à l’ancienne.'],
  'plateau-de-80-mini-clubs': ['Sandwichs en triangles, sur pain de mie nature, complet et paprika : saumon fumé et aneth, comté et beurre aux noix, fromage frais au pesto et tomate.'],
  'plateau-de-20-mini-bokits': ['Le petit pain frit des Antilles, doré et garni de poulet, de bœuf ou de morue.'],
  'plateau-californias-et-makis-40-pieces': ['Pour 8 à 9 personnes en cocktail (4 à 5 pièces par personne). Si vous êtes plus nombreux, ajoutez des plateaux.', 'Préparé le jour de votre événement par nos chefs, avec des ingrédients frais. Baguettes, sauces soja salée et sucrée et wasabi sont offerts, en proportion de la commande.'],
  'plateau-japonais-38-pieces': ['Pour 8 à 9 personnes en cocktail (4 à 5 pièces par personne). Si vous êtes plus nombreux, ajoutez des plateaux.', 'Préparé le jour de votre événement par nos chefs, avec des ingrédients frais. Baguettes, sauces soja salée et sucrée et wasabi sont offerts, en proportion de la commande.'],
  'plateau-japonais-75-pieces': ['Comptez 3 à 4 pièces par personne. Si vous êtes plus nombreux, ajoutez des plateaux.'],
  /* animations : ce qui n'est pas compris */
  'bar-a-burrata': ['La livraison du matériel est en supplément.'],
  'animation-pates-a-la-meule-de-parmesan': [ANIM],
  'animation-ti-punch-acras-et-boudins': ['Prestation de 4 heures, dont 1 h 30 d’animation. Compris : le matériel, les alcools, les ingrédients, la glace et les verres écoresponsables.', 'En option : verres en verre à 0,99 € TTC l’un.', ANIM],
  'bar-a-pates': ['Non compris : le chef chargé de l’animation, le pack traiteur, le service et la livraison du matériel.'],
  'animation-sorbet-coco-a-l-antillaise': [ANIM],
  'animation-fontaine-a-chocolat': ['Au-delà de 60 personnes : supplément de chocolat et de chamallows, nous consulter.', ANIM],
  'crepes-a-volonte': [ANIM],
  'brioche-perdue': [ANIM],
  'animation-de-gaufre': [ANIM],
  'animation-barbe-a-papa-a-volonte': ['Barbe à papa supplémentaire : 1 € TTC.', ANIM],
  'animation-pop-corn': ['Livraison en supplément, selon votre adresse.'],
  'stand-de-churros': ['La pâte est préparée à l’avance, les churros sont faits devant vos invités.', 'Non compris : la livraison et l’animateur (39,90 € TTC de l’heure, 4 h 30 minimum : 2 h de préparation, 2 h de service et 30 min de rangement).'],
  'candy-bar-a-la-location': ['Dans les bonbonnières : fraises Tagada, bananes Haribo, réglisses, langues de chat, Dragibus, crocodiles, colliers de perles et Chupa Chups.', 'Livraison en supplément, selon votre adresse.'],
  'mini-bar-a-bonbons-sur-presentoir': ['Vos invités se servent librement.'],
  /* personnel, musique, matériel */
  barman: ['4 heures de service, puis le nombre d’heures supplémentaires que vous souhaitez.'],
  'videoprojecteur-xgimi': ['Google TV intégré : Netflix, CANAL+ et YouTube.'],
  'mentaliste-2-30-min': ['Par la suggestion et la persuasion, notre mentaliste influence vos pensées et vos décisions : une expérience dont vos invités se souviendront.'],
  'escape-game': ['Réparties en équipes, les personnes fouillent, décodent, manipulent et résolvent une série d’énigmes liées entre elles, avant la fin du chrono.'],
  tarot: ['Notre tarologue reçoit vos invités un par un, autour d’une jolie table de cartes.'],
  'verres-reutilisables-eco-responsables': ['Pour l’eau, les jus et les softs, au buffet comme au bar.'],
  'tumbler-reutilisable-eco-responsable': ['Pour la bière pression, les cocktails et les grands softs.'],
  'verre-a-vin-reutilisable-eco-responsable': ['Pour servir le vin et le champagne, en intérieur comme en extérieur.'],
  'grand-pack-traiteur-vaisselle-en-dur': ['La décoration florale est comprise.'],
  /* gâteaux et pièces montées */
  'piece-montee-romantica': ['Disponible en 30, 50 ou 80 parts.'],
  'piece-montee-bella-rosa': ['Disponible en 30, 50 ou 80 parts.'],
  'piece-montee-elegance': ['Disponible en 30, 50 ou 80 parts.'],
  'pyramide-de-macarons': ['Au choix : 91 macarons (7 étages) ou 191 macarons (10 étages).'],
  /* plats et entrées : ce que contient la recette */
  'mini-pennes-a-l-italienne-tomates-fraiches-mozzarella-basilic-olives-noires-huile-d-olive-': ['Portion de 300 g, en barquette.'],
  'acras-de-morue': ['La pâte contient de la farine, de l’eau ou du lait, et des œufs.'],
  'crevettes-antillaises-250-g': ['Crevettes décortiquées, mijotées avec tomate, oignon, ail, thym, citron vert et une pointe de piment.'],
  'sauce-chien-50-g': ['Dans la sauce : cive, oignon, ail, persil, citron vert, huile et une pointe de piment.'],
  'sauce-arachide-100-g': ['Dans la sauce : pâte d’arachide, tomate, oignon et ail.'],
  'poisson-braise-300-g': ['Marinade à l’ail, au gingembre, au citron et aux épices.'],
  'saka-saka-300-g': ['Peut être préparé avec du poulet, du bœuf ou du poisson, ou en version végétarienne.'],
  'pepe-soupe-300-g': ['Selon la recette, le bouillon est enrichi de tomates.'],
  'foie-gras-et-douceur-de-figues': ['Supplément de 1 €.'],
  'salade-de-jeunes-pousses-aux-gambas': ['Supplément de 1 €.'],
  /* boissons */
  'eau-plate-cristaline-1-5-l': [AMB], 'eau-petillante-1-5-l': [AMB], 'coca-cola-1-5-l': [AMB], 'coca-cola-zero-1-5-l': [AMB], 'jus-de-pomme-alain-milliat-1-l': [AMB],
  'chateau-la-gordonne-verite-du-terroir': [TB],
  'chateau-minuty-prestige-rose': [TB],
  'chardonnay-bio-domaine-royal-de-jarras-vin-blanc': ['Domaine conduit en agriculture biologique.'],
  'pink-flamingo-gris-de-camargue-bio-vin-rose': ['Parfait à l’apéritif et pendant le repas.'],
  'bordeaux-rose-manoir-de-la-valette': ['Des notes gourmandes de fraise et de framboise. À servir bien frais, entre 8 et 10 °C.'],
  'marrenon-luberon-classique-rose': ['À servir bien frais, entre 8 et 10 °C. Bouteille de 75 cl.'],
  'rose-saint-tropez-cotes-de-provence': ['À servir entre 8 et 10 °C. Bouteille de 75 cl.'],
  'demi-bouteille-vin-rouge-37-5-cl': ['14 % vol., 37,5 cl. Comprise au choix dans notre plateau repas Prestige.'],
  'demi-bouteille-vin-blanc-37-5-cl': ['Comprise au choix dans notre plateau repas Prestige.', 'À consommer avec modération.'],
};

/* le texte de droite (et la règle du traiteur) disait « 4 jours à l'avance », celui sous la photo « 72 h » : un seul délai, le bon */
const QUATRE_JOURS = ['carpaccio-de-tomates', 'tartare-de-noix-de-saint-jacques', 'carpaccio-de-boeuf', 'carpaccio-de-thon', 'foie-gras-et-douceur-de-figues', 'salade-de-jeunes-pousses-aux-gambas',
  'millefeuille-a-la-creme', 'le-trio-affine', 'mini-bokit-garni-morue', 'mini-pate-antillais-a-la-morue', 'mini-pate-antillais-au-boeuf', 'mini-pate-antillais-au-porc', 'mini-bokit-garni-poulet',
  'feroce-d-avocat-230-gr', 'achard-de-legumes-200-g', 'chiquetaille-de-poulet-150-g', 'blanc-manger-coco-gateau-de-10-parts'];

const lignesDe = v => (Array.isArray(v) ? v : String(v || '').split('\n')).map(x => String(x ?? ''));

async function completerSousPhoto(store) {
  if (await store.get('_migr/fichesSansTexte')) return 0;
  const at = new Date().toISOString(), avant = {};
  for (const slug of new Set([...Object.keys(AJOUTS), ...QUATRE_JOURS])) {
    const p = await store.get('produits/' + slug);
    if (!p) continue;
    let L = lignesDe(p.sousPhoto);
    if (!L.some(x => x.trim())) continue; /* rien sous la photo : la page y montre déjà la description entière */
    if (QUATRE_JOURS.includes(slug)) L = L.map(x => x.replace(/72\s?h(?:eures)?\b/g, '4 jours'));
    const plus = (AJOUTS[slug] || []).filter(t => !L.some(x => x.includes(t)));
    if (plus.length) L = [...L.join('\n').replace(/\s+$/, '').split('\n'), '', ...plus];
    if (L.join('\n') === lignesDe(p.sousPhoto).join('\n')) continue;
    avant[slug] = p.sousPhoto;
    await store.set('produits/' + slug, { ...p, sousPhoto: L, updatedAt: at });
  }
  await store.set('_migr/fichesSansTexte', { at, avant });
  return Object.keys(avant).length;
}

/* texte montré sous la photo : la « Description sous la photo », sinon la description (fiche neuve pas encore complétée) */
const texteSousPhoto = p => {
  const L = lignesDe(p.sousPhoto);
  return L.some(x => x.trim()) ? L : (p.description?.length ? lignesDe(p.description) : [p.extrait]).filter(Boolean);
};

module.exports = { AJOUTS, QUATRE_JOURS, completerSousPhoto, texteSousPhoto };
