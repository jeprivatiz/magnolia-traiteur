'use strict';
/* Formule midi chinoise « Pause Lotus » (Jean-Luc, 2026-12-03) : « dans les plats livrés à domicile en spécialité chinoise,
   une formule midi pas très chère, avec un nom sympa et plusieurs propositions : en entrée 3 nems ou 3 vapeurs ; en plat un poulet
   ou un poisson, le moins cher ; en accompagnement riz, nouilles ou vermicelles (ce qu'on a au catalogue) ; en dessert salade de
   fruits ou litchis. Prix de vente 22,90 €, prix d'achat 10,90 € ».
   - Rubrique Plateaux repas (livraison bureau / domicile), rangée avec les incontournables, drapeau chinois, à réchauffer.
   - Nom : d'abord « Pause Lotus » (Claude), puis « Plateau Bambou d’Or » (Jean-Luc, même jour).
   - Plat : la ligne la moins chère des volailles et poissons du catalogue chinois = « porc ou poulet à la sauce aigre-douce »,
     servie ici en poulet. Accompagnements du catalogue : riz cantonais ou nouilles sautées aux légumes (pas de vermicelles
     sautés au catalogue chinois). Dessert : litchis au sirop (catalogue) ou salade de fruits.
   - Prix : 22,90 € TTC ; prix d'achat 10,90 € TTC (stocké TTC comme tous les prix d'achat, le HT se calcule).
   - Boisson comprise au choix, bière chinoise et caisse réfrigérée : celles du Jardin de Canton.
   - Photos : photos de Jean-Luc (brouillon, dossier chinois-menus).
   Créé une fois (_migr/formuleMidiChinoise) ; une fiche déjà présente n'est jamais réécrite. */

const SLUG = 'plateau-repas-pause-lotus';
const NOM = 'Plateau de Maître Chang'; /* nom choisi par Jean-Luc : « Pause Lotus » → « Plateau Bambou d’Or » (2026-12-03) → « Plateau de Maître Chang » (2026-12-08) */
const PRIX = 2290;
const ACHAT_TTC = 1090;
const M = '/site/c/chinois-menus/';

const idOpt = label => label.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const groupe = (id, titre, singulier, aide, labels) => ({ id, titre, singulier, unite: singulier, par: 'plateau', mode: 'quantites', minParVariete: 1, facultatif: false,
  aide, options: labels.map(label => ({ id: idOpt(label), label, supCents: 0 })) });

const CHOIX = {
  entree: ['3 nems au poulet', '3 bouchées vapeur aux crevettes'],
  /* Jean-Luc (2026-12-03) : poulet ou poisson au choix ; le partenaire fait n'importe quel plat, donc les plus vendeurs, pas les moins chers */
  plat: ['Poulet à la citronnelle', 'Poulet aux noix de cajou', 'Poulet à la sauce aigre-douce', 'Filet de poisson à la sauce aigre-douce', 'Filet de poisson au sel et au poivre'],
  accompagnement: ['Riz cantonais', 'Nouilles sautées aux légumes'],
  dessert: ['Salade de fruits frais', 'Litchis au sirop'],
};
const GROUPES = [
  groupe('entree', 'Votre entrée', 'entrée', 'Une entrée par formule : 3 nems ou 3 bouchées vapeur. Indiquez combien de chaque : pour 4 formules, par exemple 3 nems et 1 vapeur.', CHOIX.entree),
  groupe('plat', 'Votre plat', 'plat', 'Un plat par formule : poulet ou poisson. Indiquez combien de chaque : pour 4 formules, par exemple 2 poulets à la citronnelle, 1 poulet aux noix de cajou et 1 poisson.', CHOIX.plat),
  groupe('accompagnement', 'Votre accompagnement', 'accompagnement', 'Un accompagnement par formule, servi avec le plat. Indiquez combien de chaque.', CHOIX.accompagnement),
  groupe('dessert', 'Votre dessert', 'dessert', 'Un dessert par formule. Indiquez combien de chaque.', CHOIX.dessert),
];

const EXTRAIT = 'La formule midi chinoise : 3 nems ou 3 bouchées vapeur · Poulet ou poisson au choix · Riz cantonais ou nouilles sautées · Salade de fruits ou litchis.';
const PHOTOS = [
  { src: M + 'porc-aigre-doux-sans-logo-20261106.webp.webp', alt: 'Émincé sauce aigre-douce aux poivrons sur un lit de riz' },
  { src: M + 'poulet-citronnelle.webp.webp', alt: 'Poulet sauté à la citronnelle' },
  { src: '/site/c/chinois-carte/poulet-aux-noix-de-cajou.webp', alt: 'Poulet sauté aux noix de cajou' },
  { src: '/site/c/chinois-carte/filet-de-poisson-a-la-sauce-aigre-douce.webp', alt: 'Filet de poisson à la sauce aigre-douce' },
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
    '- **Plat au choix** : poulet à la citronnelle, poulet aux noix de cajou, poulet à la sauce aigre-douce, filet de poisson à la sauce aigre-douce ou filet de poisson au sel et au poivre',
    '- **Accompagnement au choix** : riz cantonais ou nouilles sautées aux légumes',
    '- **Dessert au choix** : salade de fruits frais ou litchis au sirop',
    ...boissons, '',
    'Livré dans des bols kraft à couvercle transparent (dessert en barquette kraft), avec la carte du menu, baguettes, fourchette, serviette et lingette.',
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

/* Jean-Luc (2026-12-03, 2e version) : nom « Plateau Bambou d’Or » et plat au choix, poulet ou poisson.
   Fiche déjà en ligne : nom, choix, texte, extrait et photos remplacés une fois (_migr/formuleMidiChinoise2) ; prix et autres groupes gardés. */
async function platAuChoix(store) {
  if (await store.get('_migr/formuleMidiChinoise2')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const ids = GROUPES.map(g => g.id);
    const autres = (p.groupes || []).filter(g => !ids.includes(g.id));
    const ancien = (p.sousPhoto || []).filter(l => /^- \*\*Boissons?|abus d’alcool/.test(l));
    const commande = (p.sousPhoto || []).find(l => /^À commander/.test(l)) || 'À commander la veille avant midi pour le lendemain.';
    const mention = (p.sousPhoto || []).some(l => /^\*\*🔥/.test(l)) ? require('./plateaux-repas').MENTION_MICRO_ONDES : '';
    await store.set('produits/' + SLUG, { ...p, titre: NOM + ' (chinois)', extrait: EXTRAIT, description: [EXTRAIT],
      groupes: [...GROUPES.map(g => ({ ...g })), ...autres], sousPhoto: sousPhoto(ancien, commande, mention), sousPhotoAuto: false,
      photos: PHOTOS.map(x => ({ ...x })), seoTitre: null, seoDescription: null, seoAuto: null, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/formuleMidiChinoise2', { at: new Date().toISOString() });
  return true;
}

/* Jean-Luc (2026-12-08) : « tu as oublié de mettre le drapeau chinois pour le plateau Bambou d'Or » : l'origine entre parenthèses
   manquait dans le titre (règle du 2026-12-02 : « Plateau Nom (origine) », le drapeau suit). Une fois ; un titre déjà avec parenthèse est gardé. */
async function titreOrigine(store) {
  if (await store.get('_migr/bambouDorChinois')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p && !/\(/.test(p.titre || '')) await store.set('produits/' + SLUG, { ...p, titre: String(p.titre || NOM).trim() + ' (chinois)', updatedAt: new Date().toISOString() });
  await store.set('_migr/bambouDorChinois', { at: new Date().toISOString() });
  return !!p;
}
/* Jean-Luc (2026-12-08) : « changer le nom du plateau Bambou d'Or chinois par le plateau de Maître Chang ». Une fois ; adresse inchangée. */
async function maitreChang(store) {
  if (await store.get('_migr/maitreChang')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const r = v => typeof v === 'string' ? v.replace(/Plateau Bambou d[’']Or/g, NOM).replace(/Bambou d[’']Or/g, 'Maître Chang') : v;
    const rs = v => Array.isArray(v) ? v.map(r) : r(v);
    await store.set('produits/' + SLUG, { ...p, titre: NOM + ' (chinois)', extrait: r(p.extrait), description: rs(p.description), sousPhoto: rs(p.sousPhoto),
      photos: (p.photos || []).map(x => ({ ...x, alt: r(x.alt) })), seoTitre: null, seoDescription: null, seoAuto: null, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/maitreChang', { at: new Date().toISOString() });
  return !!p;
}
module.exports = { maitreChang, titreOrigine, SLUG, NOM, PRIX, ACHAT_TTC, CHOIX, GROUPES, PHOTOS, creerFormuleMidiChinoise, platAuChoix };
