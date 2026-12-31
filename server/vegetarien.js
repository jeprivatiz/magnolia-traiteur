'use strict';
/* Produits végétariens et véganes (Jean-Luc, 2026-11-29).
   La rubrique d'accueil « Traiteur végétarien et vegan » devient « Produits végétariens et véganes » et rassemble, en plus
   de ses formules, tous les produits des spécialités qui sont sans viande ni poisson d'après leur présentation et leur
   composition, rangés par spécialité. Chaque produit porte le champ `regime` : 'vegan' (aucun produit animal) ou
   'vegetarien' (lait, crème, fromage, œufs, beurre ou miel). L'étiquette s'affiche sur les vignettes et les fiches ;
   elle se change dans Back-office > Catalogue > fiche (« Régime alimentaire »).
   Laissés de côté (composition douteuse) : féroce d'avocat, blanc-manger coco, haricots rouges antillais, sanbousek,
   pépé soupe, saka saka, green plate, momos, sipi goan. Doublons africains non repris : samoussas-legumes,
   salade-de-fruits-exotiques-africain. Les formules de buffet à choix mixtes et les sushis ne sont pas repris. */
const SLUG = 'traiteur-vegetarien-vegan';
const NOM = 'Produits végétariens et véganes';
const REGIMES = { vegan: 'Végan', vegetarien: 'Végétarien' };
/* sections de la rubrique, dans l'ordre (clés ajoutées à RANGEMENTS dans server/seed.js) */
const SECTIONS = [
  ['veg-formules', 'Nos buffets et cocktails végétariens'],
  ['veg-halal', 'Nos cocktails halal'],
  ['veg-indien', 'Spécialités indiennes'],
  ['veg-libanais', 'Spécialités libanaises'],
  ['veg-africain', 'Spécialités africaines'],
  ['veg-chinois', 'Spécialités chinoises'],
  ['veg-antillais', 'Spécialités antillaises'],
  ['veg-italien', 'Spécialités italiennes'],
  ['veg-francais', 'Spécialités françaises'],
  ['veg-couscous', 'Couscous'],
];
const SECTION_DE = { 'buffet-indien': 'veg-indien', 'buffet-libanais': 'veg-libanais', 'buffet-africain': 'veg-africain', 'buffet-chinois': 'veg-chinois', 'buffet-antillais': 'veg-antillais', 'buffet-italien': 'veg-italien', 'couscous-party': 'veg-couscous' };
const LISTE = {
  'buffet-antillais': {
    vegan: ['achard-de-legumes-200-g', 'piment-fort-pot-de-90-grammes', 'riz-nature-antillais', 'mini-brochette-de-banane-antillais'],
    vegetarien: ['gateau-mont-blanc-fait-maison-10-parts', 'sorbet-coco-antillais-1l-fait-maison', 'animation-sorbet-coco-antillais-1h30', 'gratin-de-bananes-plantains-antillais', 'gratin-de-christophines-selon-la-saison-antillais', 'gratin-de-patates-douces-et-giraumon-antillais', 'gratin-d-igname-antillais'],
  },
  'buffet-chinois': {
    vegan: ['raviolis-aux-legumes-chinois', 'nems-aux-legumes-chinois', 'salade-de-soja-nature-chinois', 'chou-chinois-saute-nature-chinois', 'soja-saute-chinois', 'champignons-noirs-sautes-chinois', 'legumes-chop-suey-chinois', 'pommes-de-terre-sautees-au-sel-et-au-poivre-chinois', 'riz-nature-chinois', 'riz-gluant-a-la-vapeur-chinois', 'perles-coco-chinois', 'mochi-chinois', 'litchis-au-sirop-chinois'],
    vegetarien: ['omelette-aux-legumes-foo-yong-chinois', 'nouilles-sautees-aux-legumes-chinois', 'riz-saute-aux-legumes-chinois'],
  },
  'buffet-indien': {
    vegan: ['oignon-bhajia-beignets-d-oignons-a-la-farine-de-pois-chiches-indien', 'begnan-pakora-beignets-d-aubergines-a-la-farine-de-pois-chiches-indien', 'mix-pakora-assortiment-de-beignets-de-legumes-indien', 'soupe-de-lentilles-multagni-indien', 'soupe-de-tomates-nepalaise-tamatar-ko-indien', 'bharta-mashala-indien', 'traven-karela-indien', 'daal-bhaat-tarkari-indien', 'biryani-aux-legumes-indien', 'baigan-bhurta-indien', 'aloo-chana-mashala-indien', 'mix-vegetable-indien', 'riz-au-safran-indien', 'riz-jeera-au-cumin-indien', 'riz-mattar-pulao-aux-petits-pois-indien', 'tandoori-roti-chapati-indien', 'salade-de-fruits-de-goa-indien'],
    vegetarien: ['samossas-legumes-pommes-de-terre-epicees-oignons-et-petits-pois-sauce-au-yaourt-et-crudite', 'kinkiri-legumes-yaourt-et-epices-indien', 'daal-jhaneko-indien', 'dal-tarka-indien', 'chow-chow-vegetarien-indien', 'palak-paneer-indien', 'mattar-paneer-indien', 'legumes-shahi-korma-indien', 'riz-kashmiri-indien', 'naan-indien', 'cheese-naan-indien', 'cheese-naan-epice-indien', 'cheese-naan-a-l-ail-indien', 'naan-a-l-ail-ou-aux-oignons-indien', 'kashmiri-naan-indien', 'paratha-indien', 'masala-kulcha-indien', 'gulab-jamun-boulettes-de-pate-frites-sirop-epais-parfume-a-la-cardamome-indien', 'malai-flan-indien-a-la-rose-fait-maison-indien', 'lassi-boisson-traditionnelle-au-yaourt-a-differents-parfums-indien', 'pista-kulfi-indien', 'mango-kulfi-indien', 'halwa-maison-indien', 'kheer-riz-au-lait-indien-indien'],
  },
  'buffet-libanais': {
    vegan: ['houmous-libanais', 'feuilles-de-vigne-au-riz-libanais', 'salade-de-boulgour-libanais', 'salade-fattouche-libanais', 'roulade-de-zaatar-manaish-libanais', 'moutabal-libanais', 'taboule-libanais', 'caviar-d-aubergine-libanais', 'kebbe-vegetarien-boulette-libanais', 'fatayer-aux-epinards-libanais', 'falafel-libanais', 'manakish-zaatar-libanais', 'moussake-libanaise-aubergines-poivrons-tomates-et-pois-chiches-libanais', 'aubergine-fondante-vegan-egrene-bio-tomate-persil-et-pignons-libanais', 'daoud-bacha-vegan-boulettes-veganes-bio-sauce-tomate-libanais', 'boulghour-a-la-tomate-libanais', 'boulghour-aux-vermicelles-libanais', 'riz-oriental-libanais', 'riz-oriental-aux-vermicelles-et-pignons-libanais', 'riz-au-safran-et-petits-raisins-secs-libanais', 'riz-aux-feves-libanais', 'riz-a-l-aneth-libanais', 'meghli-pudding-a-la-cannelle-et-au-carvi-saupoudre-de-noix-de-coco-rapee-et-de-morceaux-d-'],
    vegetarien: ['roulade-de-fromage-feta-libanais', 'fatayer-au-fromage-libanais', 'rikakat-au-fromage-libanais', 'baklawa-pistache-et-noix-de-cajou-libanais', 'mohallabiech-pudding-libanais-saupoudre-de-pistaches-vertes-concassees-au-sirop-de-fleur-d', 'halawet-el-jibn-a-base-de-semoule-de-fromage-d-achta-et-de-confiture-de-petales-de-rose-li', 'osmaliyeh-cheveux-d-ange-croustillants-garnis-de-creme-et-arroses-de-sirop-parfume-a-la-fl'],
  },
  'buffet-italien': {
    vegan: [],
    vegetarien: ['mini-pennes-a-l-italienne-tomates-fraiches-mozzarella-basilic-olives-noires-huile-d-olive-'],
  },
  'buffet-africain': {
    vegan: ['acras-de-legumes', 'puff-puff', 'samoussa-legumes', 'riz-blanc', 'niebes-200-g', 'riz-aux-legumes', 'salade-de-fruits-exotiques', 'alloco-300g-pers', 'attieke', 'foutou-300g-pers', 'salade-de-4-fruits-de-saison-250-g', 'ablo-200g-pers', 'placali-300g-pers', 'coffret-de-fruits-frais-pour-8-10-pers', 'brochettes-de-fruits-frais-plateau-de-20-brochettes', 'corbeille-exotique'],
    vegetarien: ['gratin-de-bananes-plantin', 'plateau-de-patisseries-orientales-10-pieces', 'gateau-a-l-ananas-fait-maison-gateau-de-10-parts', 'flan-coco-fait-maison-gateau-de-10-parts'],
  },
  'couscous-party': {
    vegan: ['couscous-vegetarien'],
    vegetarien: [],
  },
};
const FORMULES = ['buffet-vegetarien', 'petit-cocktail-vegetarien-14-pieces-salees', 'grand-cocktail-dinatoire-vegetarien-sale-et-sucre'];

const regimeNom = r => REGIMES[r] || '';

/* une seule fois : rubrique renommée et rangée en sections, produits rattachés avec leur étiquette */
async function migrer(store, cat) {
  if (await store.get('_migr/produitsVegetariens')) return;
  const now = new Date().toISOString();
  const rb = await store.get('rubriques/' + SLUG);
  if (rb) await store.set('rubriques/' + SLUG, {
    ...rb, nom: NOM, titrePage: NOM, parSections: true, ordreSections: SECTIONS.map(([k]) => k),
    titresSections: { ...(rb.titresSections || {}), ...Object.fromEntries(SECTIONS) },
    chapo: 'Tous nos produits sans viande ni poisson, rangés par spécialité : indien, libanais, africain, chinois, antillais… Les produits véganes sont signalés.',
    introTitre: 'Tout le goût, sans viande ni poisson',
    introTexte: 'Nos buffets et cocktails végétariens, et tous les produits de nos spécialités du monde préparés sans viande ni poisson : houmous et falafels, pakoras et dal, nems aux légumes, alloco, gratins créoles, desserts…\nChaque produit porte son étiquette : « Végan » quand il ne contient aucun produit d’origine animale, « Végétarien » quand il contient du lait, de la crème, du fromage, des œufs ou du beurre.',
    seoTitre: 'Produits végétariens et véganes | Magnolia Traiteur',
    seoDescription: 'Buffets végétariens et produits véganes de nos spécialités du monde : indien, libanais, africain, chinois, antillais. Livraison 7 j/7 en Île-de-France.',
    seoAuto: null,
  });
  const voulu = new Map();
  for (const [sous, g] of Object.entries(LISTE)) for (const reg of ['vegan', 'vegetarien']) for (const s of g[reg]) voulu.set(s, [SECTION_DE[sous], reg]);
  for (const s of FORMULES) voulu.set(s, ['veg-formules', 'vegetarien']);
  let n = 0;
  for (const { id, data: p } of await store.list('produits')) {
    const v = p && voulu.get(p.slug || id);
    if (!v) continue;
    const [section, regime] = v;
    const autres = p.rubrique === SLUG ? (p.autresRubriques || []) : [...new Set([...(p.autresRubriques || []), SLUG])];
    await store.set('produits/' + id, { ...p, autresRubriques: autres, rangements: { ...(p.rangements || {}), [SLUG]: section }, regime: p.regime || regime, updatedAt: now });
    n++;
  }
  cat?.invalidate?.();
  await store.set('_migr/produitsVegetariens', { at: now, fiches: n });
  if (n) console.log(`[demarrage] Produits végétariens et véganes : ${n} fiches rangées par spécialité`);
}

/* Spécialités françaises (Jean-Luc, 2026-11-29, 2e passage) : produits de La carte Magnolia sans viande ni poisson.
   Les formules de cocktail et le Buffet des traditions ont des pièces à la viande ou au poisson : pas repris.
   Laissés de côté (gélatine possible) : entremets chocolat-praliné, entremets poire-caramel, douceur vanille-passion.
   Tartiflette : lardons, pas reprise. */
const FRANCAIS = { vegetarien: ['carpaccio-de-tomates', 'paris-brest-praline', 'millefeuille-a-la-creme', 'opera-chocolat-cafe', 'le-trio-affine'] };
async function migrerFrancais(store, cat) {
  if (await store.get('_migr/produitsVegetariensFr')) return;
  const now = new Date().toISOString();
  const rb = await store.get('rubriques/' + SLUG);
  if (rb) {
    const ordre = (rb.ordreSections || SECTIONS.map(([k]) => k)).filter(k => k !== 'veg-francais');
    const i = ordre.indexOf('veg-italien');
    ordre.splice(i < 0 ? ordre.length : i + 1, 0, 'veg-francais');
    await store.set('rubriques/' + SLUG, { ...rb, ordreSections: ordre, titresSections: { ...(rb.titresSections || {}), 'veg-francais': 'Spécialités françaises' } });
  }
  let n = 0;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || !FRANCAIS.vegetarien.includes(p.slug || id)) continue;
    const autres = p.rubrique === SLUG ? (p.autresRubriques || []) : [...new Set([...(p.autresRubriques || []), SLUG])];
    await store.set('produits/' + id, { ...p, autresRubriques: autres, rangements: { ...(p.rangements || {}), [SLUG]: 'veg-francais' }, regime: p.regime || 'vegetarien', updatedAt: now });
    n++;
  }
  cat?.invalidate?.();
  await store.set('_migr/produitsVegetariensFr', { at: now, fiches: n });
  if (n) console.log(`[demarrage] Produits végétariens : ${n} fiches françaises ajoutées`);
}

/* Rubrique élargie au halal (Jean-Luc, 2026-12-31) : « mettre produits végétariens, vegan et halal », et le Cocktail 18 pièces halal
   quitte Cocktails & buffets français pour cette rubrique (son ancienne adresse redirige toute seule en 301).
   Une seule fois ; un texte de la rubrique changé au back-office n'est jamais remplacé. */
const NOM_HALAL = 'Produits végétariens, vegan et halal';
const HALAL = ['cocktail-18-pieces-halal'];
async function migrerHalal(store, cat) {
  if (await store.get('_migr/rubriqueHalal1')) return false;
  const now = new Date().toISOString();
  const rb = await store.get('rubriques/' + SLUG);
  if (rb) {
    const ordre = (rb.ordreSections || SECTIONS.map(([k]) => k)).filter(k => k !== 'veg-halal');
    ordre.splice(ordre.indexOf('veg-formules') + 1, 0, 'veg-halal');
    const n = { ...rb, nom: NOM_HALAL, titrePage: NOM_HALAL, ordreSections: ordre, titresSections: { ...(rb.titresSections || {}), 'veg-halal': 'Nos cocktails halal' }, updatedAt: now };
    if (/^Tous nos produits sans viande ni poisson, rangés par spécialité/.test(rb.chapo || '')) n.chapo = 'Tous nos produits végétariens et véganes, rangés par spécialité, et nos cocktails halal.';
    if (rb.introTitre === 'Tout le goût, sans viande ni poisson') n.introTitre = 'Tout le goût, pour tous vos invités';
    if (/^Nos buffets et cocktails végétariens, et tous les produits/.test(rb.introTexte || '')) n.introTexte = rb.introTexte + '\nPour vos invités qui mangent halal, retrouvez aussi notre cocktail préparé avec des viandes halal.';
    await store.set('rubriques/' + SLUG, n);
  }
  const faits = await deplacerHalal(store, HALAL, now);
  cat?.invalidate?.();
  await store.set('_migr/rubriqueHalal1', { at: now, faits });
  return true;
}
/* Le Cocktail 22 pièces halal rejoint le 18 pièces (2026-12-31, choix proposé à Jean-Luc), une fois */
async function migrerHalal22(store, cat) {
  if (await store.get('_migr/rubriqueHalal2')) return false;
  const now = new Date().toISOString();
  const faits = await deplacerHalal(store, ['cocktail-22-pieces-halal'], now);
  const rb = await store.get('rubriques/' + SLUG), un = 'notre cocktail préparé avec des viandes halal';
  if (String(rb?.introTexte || '').includes(un)) await store.set('rubriques/' + SLUG, { ...rb, introTexte: rb.introTexte.replace(un, 'nos cocktails préparés avec des viandes halal'), updatedAt: now });
  cat?.invalidate?.();
  await store.set('_migr/rubriqueHalal2', { at: now, faits });
  return true;
}
async function deplacerHalal(store, ids, now) {
  const faits = [];
  for (const id of ids) {
    const p = await store.get('produits/' + id);
    if (!p) continue;
    const { 'cocktails-buffets': _o, ...ordres } = p.ordres || {};
    await store.set('produits/' + id, { ...p, rubrique: SLUG, autresRubriques: (p.autresRubriques || []).filter(r => r !== 'cocktails-buffets' && r !== SLUG),
      rangement: 'veg-halal', rangements: { ...(p.rangements || {}), [SLUG]: 'veg-halal' }, ...(p.ordres ? { ordres } : {}), halal: true, updatedAt: now });
    faits.push(id);
  }
  return faits;
}

module.exports = { NOM_HALAL, HALAL, migrerHalal, migrerHalal22, SLUG, NOM, REGIMES, SECTIONS, LISTE, FORMULES, FRANCAIS, regimeNom, migrer, migrerFrancais };
