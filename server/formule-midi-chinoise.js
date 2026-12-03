'use strict';
/* Formule midi chinoise « Pause Lotus » (Jean-Luc, 2026-12-03) : « dans les plats livrés à domicile en spécialité chinoise,
   une formule midi pas très chère, avec un nom sympa et plusieurs propositions : en entrée 3 nems ou 3 vapeurs ; en plat un poulet
   ou un poisson, le moins cher ; en accompagnement riz, nouilles ou vermicelles (ce qu'on a au catalogue) ; en dessert salade de
   fruits ou litchis. Prix de vente 22,90 €, prix d'achat 10,90 € ».
   - Rubrique Plateaux repas (livraison bureau / domicile), rangée avec les incontournables, drapeau chinois, à réchauffer.
   - Nom choisi par Claude : « Pause Lotus ».
   - Plat : la ligne la moins chère des volailles et poissons du catalogue chinois = « porc ou poulet à la sauce aigre-douce »,
     servie ici en poulet. Accompagnements du catalogue : riz cantonais ou nouilles sautées aux légumes (pas de vermicelles
     sautés au catalogue chinois). Dessert : litchis au sirop (catalogue) ou salade de fruits.
   - Prix : 22,90 € TTC ; prix d'achat 10,90 € TTC (stocké TTC comme tous les prix d'achat, le HT se calcule).
   - Boisson comprise au choix, bière chinoise et caisse réfrigérée : celles du Jardin de Canton.
   - Photos : photos de Jean-Luc (brouillon, dossier chinois-menus).
   Créé une fois (_migr/formuleMidiChinoise) ; une fiche déjà présente n'est jamais réécrite. */

const SLUG = 'plateau-repas-pause-lotus';
const NOM = 'Plateau Pause Lotus, formule midi';
const PRIX = 2290;
const ACHAT_TTC = 1090;
const M = '/site/c/chinois-menus/';

const idOpt = label => label.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const groupe = (id, titre, singulier, aide, labels) => ({ id, titre, singulier, unite: singulier, par: 'plateau', mode: 'quantites', minParVariete: 1, facultatif: false,
  aide, options: labels.map(label => ({ id: idOpt(label), label, supCents: 0 })) });

const CHOIX = {
  entree: ['3 nems au poulet', '3 bouchées vapeur aux crevettes'],
  accompagnement: ['Riz cantonais', 'Nouilles sautées aux légumes'],
  dessert: ['Salade de fruits frais', 'Litchis au sirop'],
};
const PLAT = 'Poulet à la sauce aigre-douce, poivrons et ananas';
const GROUPES = [
  groupe('entree', 'Votre entrée', 'entrée', 'Une entrée par formule : 3 nems ou 3 bouchées vapeur. Indiquez combien de chaque : pour 4 formules, par exemple 3 nems et 1 vapeur.', CHOIX.entree),
  groupe('accompagnement', 'Votre accompagnement', 'accompagnement', 'Un accompagnement par formule, servi avec le poulet aigre-doux. Indiquez combien de chaque.', CHOIX.accompagnement),
  groupe('dessert', 'Votre dessert', 'dessert', 'Un dessert par formule. Indiquez combien de chaque.', CHOIX.dessert),
];

const EXTRAIT = 'La formule midi chinoise : 3 nems ou 3 bouchées vapeur · Poulet aigre-doux · Riz cantonais ou nouilles sautées · Salade de fruits ou litchis.';
const PHOTOS = [
  { src: M + 'porc-aigre-doux-sans-logo-20261106.webp.webp', alt: 'Émincé sauce aigre-douce aux poivrons sur un lit de riz' },
  { src: M + 'nems-poulet.webp.webp', alt: 'Nems croustillants, salade, menthe et sauce' },
  { src: M + 'bouchees-crevettes-sans-logo-20261106.webp.webp', alt: 'Bouchées vapeur aux crevettes dans leur panier en bambou' },
  { src: M + 'riz-cantonais-sans-logo-20261106.webp.webp', alt: 'Riz cantonais' },
  { src: M + 'nouilles-legumes-sans-logo-20261106.webp.webp', alt: 'Nouilles sautées aux légumes' },
  { src: M + 'litchis-sirop.webp.webp', alt: 'Litchis au sirop' },
];
const ALLERGENES = ['Gluten', 'Crustacés', 'Œufs', 'Soja', 'Sésame', 'Poissons'];

function sousPhoto(boissons, commande, mention) {
  return ['Le déjeuner chinois qui fait du bien, sans se ruiner : un vrai repas complet, livré au bureau ou à la maison, que chacun compose à son goût.', '',
    ...(mention ? ['**🔥 ' + mention + '.**', ''] : []),
    '- **Entrée au choix** : 3 nems au poulet croustillants avec leur sauce, ou 3 bouchées vapeur aux crevettes',
    '- **Plat** : poulet à la sauce aigre-douce, poivrons et ananas, le grand classique des tables chinoises',
    '- **Accompagnement au choix** : riz cantonais ou nouilles sautées aux légumes',
    '- **Dessert au choix** : salade de fruits frais ou litchis au sirop',
    ...boissons, '',
    'Livré dans un plateau individuel fermé, avec baguettes, fourchette, serviette et lingette.',
    commande];
}

async function creerFormuleMidiChinoise(store) {
  if (await store.get('_migr/formuleMidiChinoise')) return false;
  const now = new Date().toISOString();
  if (!(await store.get('produits/' + SLUG))) {
    const PR = require('./plateaux-repas');
    const canton = (await store.get('produits/plateau-repas-jardin-de-canton')) || {};
    const autres = (canton.groupes || []).filter(x => ['boisson', 'alcool', 'sac'].includes(x.id)).map(x => ({ ...x }));
    if (!autres.some(x => x.id === 'boisson')) autres.unshift(PR.GROUPE_BOISSON);
    if (!autres.some(x => x.id === 'sac')) autres.push(PR.GROUPE_SAC);
    let boissons = (canton.sousPhoto || []).filter(l => /^- \*\*Boissons?|abus d’alcool/.test(l));
    if (!boissons.length) boissons = ['- **Boisson au choix** : Coca-Cola (canette), Coca-Cola Zéro (canette), eau Evian (50 cl), eau pétillante San Pellegrino (50 cl) ou jus d’orange (canette)'];
    const commande = (canton.sousPhoto || []).find(l => /^À commander/.test(l)) || 'À commander la veille avant midi pour le lendemain.';
    await store.set('produits/' + SLUG, {
      id: SLUG, slug: SLUG, rubrique: PR.SLUG, autresRubriques: [], rangement: 'plateaux-jour', moisPlateau: [],
      titre: NOM + ' (chinois)', origine: 'chinois', temperature: 'chaud',
      prixCents: PRIX, coutCents: ACHAT_TTC, prixTexte: null, unite: 'plateau', min: 1, minimumTexte: null,
      delaiCommande: 'la veille avant midi pour le lendemain', minCommandeCents: PR.MIN_CMD,
      extrait: EXTRAIT, description: [EXTRAIT],
      sousPhoto: sousPhoto(boissons, commande, PR.MENTION_MICRO_ONDES), sousPhotoAuto: false,
      photos: PHOTOS.map(p => ({ ...p })), photosOrigine: [],
      video: null, sections: [], details: [], variantes: [], regles: {}, groupes: [...GROUPES.map(g => ({ ...g })), ...autres],
      ordre: (typeof canton.ordre === 'number' ? canton.ordre : -0.5) + 0.04, statut: 'visible', maison: false, tva: 10,
      allergenes: ALLERGENES, allergenesAuto: false, regime: '', aCompleter: false,
      creeLe: now, updatedAt: now,
    });
  }
  await store.set('_migr/formuleMidiChinoise', { at: now });
  return true;
}

module.exports = { SLUG, NOM, PRIX, ACHAT_TTC, CHOIX, PLAT, GROUPES, PHOTOS, creerFormuleMidiChinoise };
