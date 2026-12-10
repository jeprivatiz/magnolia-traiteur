'use strict';
/* Cocktail Signature Magnolia (Jean-Luc, 2026-12-09) : nouveau cocktail de la rubrique Cocktails & buffets français.
   Sa dictée : « 20 pièces · 12 salées, cassolette, 2 mini-bouchées et 6 sucrées » ; cassolette au choix (risotto aux cèpes,
   ratatouille, bœuf bourguignon-riz, risotto Saint-Jacques-crevettes sauce Chardonnay + 1 €/personne, poêlée champignons-asperges) ;
   mini-bouchées = assortiment de 5 recettes, ou cassolette avec croustillant de homard ; 6 pièces sucrées.
   Prix de vente 34,90 € TTC par personne, prix d'achat 22 € HT (stocké TTC, comme le back-office).
   Nom : « Cocktail Traiteur Magnolia » jugé trop commun par Jean-Luc ; nom choisi par Claude : « Cocktail Signature Magnolia ».
   - Froid / chaud : seulement ce qui est sûr (canapés, mini-clubs, wraps, brochettes = froid ; cassolettes = chaud).
   - 10 personnes minimum (comme le Petit cocktail Magnolia), placé juste après le Grand Cocktail Magnolia.
   - Photos : vraies photos déjà sur le site, sans texte ni logo.
   - La formule de Gestion des plateaux n'est PAS créée (Jean-Luc la fait lui-même) ; la fiche y apparaît d'office (rubrique).
   - Si une fiche vide du même nom existe (Gestion des plateaux › « Créer la formule »), elle est complétée ; une fiche avec un
     prix n'est jamais réécrite. Une seule fois (_migr/cocktailSignature1). */

const AL = require('./allergenes');
const { ordreDans } = require('./catalogue');

const SLUG = 'cocktail-signature-magnolia';
const NOM = 'Cocktail Signature Magnolia';
const R = 'cocktails-buffets';
const PRIX = 3490;
const ACHAT_HT = 2200;
const MIN = 10;
const SUP_RISOTTO_SJ = 100;
const SUP_HOMARD = 500; /* Jean-Luc, 2026-12-09 : + 5 € par personne */

const CASSOLETTES = [
  ['risotto-cepes', 'Risotto aux cèpes', 0],
  ['ratatouille', 'Ratatouille', 0],
  ['bourguignon-riz', 'Bœuf bourguignon et riz', 0],
  ['risotto-saint-jacques', 'Risotto Saint-Jacques et crevettes, sauce Chardonnay', SUP_RISOTTO_SJ],
  ['poelee-champignons-asperges', 'Poêlée de champignons et asperges', 0],
  /* Jean-Luc, 2026-12-09 : la cassolette homard va dans le choix des cassolettes, plus dans les mini-bouchées */
  ['cassolette-homard', 'Cassolette avec croustillant de homard', SUP_HOMARD],
];
const RECETTES_BOUCHEES = 'champignon, ail et persil ; tartiflette ; saumon et aneth ; tomate, chèvre et basilic ; chou-fleur et brocoli';

/* photos de petites cassolettes chaudes (Jean-Luc, 2026-12-09 : « 2 photos de petites cassolettes chaudes, la cassolette en photo
   principale ») : vraies photos Pexels (licence libre), sans texte. 32710323 = mini-casseroles en cuivre (ragoût de bœuf + gratin),
   36580452 = mini-cocotte rouge gratinée. */
const PHOTOS_CASSOLETTES = [
  { src: 'https://images.pexels.com/photos/32710323/pexels-photo-32710323/free-photo-of-cuisine-francaise-rustique-avec-ustensiles-de-cuisine-en-cuivre.png?auto=compress&cs=tinysrgb&w=1600', alt: 'Petites cassolettes chaudes en cuivre : bœuf mijoté et gratin' },
  { src: 'https://images.pexels.com/photos/36580452/pexels-photo-36580452.jpeg?auto=compress&cs=tinysrgb&w=1600', alt: 'Mini-cocotte chaude gratinée servie à la cuillère' },
];
const PHOTOS = [
  ...PHOTOS_CASSOLETTES,
  { src: 'https://images.pexels.com/photos/36933442/pexels-photo-36933442.jpeg?auto=compress&cs=tinysrgb&w=2400', alt: 'Plateau de canapés de réception variés' },
  { src: '/site/c/brochure/mini-brochettes-plateau.webp', alt: 'Mini-brochettes de saumon servies sur ardoise' },
  { src: '/site/c/coffrets/plateau-mini-wraps.webp', alt: 'Mini-wraps garnis sur planche en bois' },
  { src: '/site/c/coffrets/mini-clubs-buffet-olives-vertes.webp', alt: 'Mini-clubs sandwichs et olives vertes' },
  { src: '/site/c/italien-buffets/risotto-champignons.webp', alt: 'Risotto aux champignons servi chaud' },
  { src: '/site/c/cocktail7-photos/assortiment-sucre.webp.webp', alt: 'Assortiment de petits fours sucrés : éclairs, tartelettes, opéras' },
  { src: '/site/c/bandeaux-lp/animations-sucrees-mignardises.webp', alt: 'Mignardises sucrées sur présentoir de buffet' },
];

const EXTRAIT = '20 pièces par personne : 11 pièces salées, une cassolette chaude au choix, 2 mini-bouchées et 6 pièces sucrées.';
const PHRASE = 'Notre cocktail dînatoire le plus complet en rapport qualité-prix : des canapés et mini-pièces froides, une cassolette servie chaude et un final sucré.';
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

const SOUS_PHOTO = [
  PHRASE,
  '',
  '**CE QUI EST COMPRIS (PAR PERSONNE)**',
  '- **11 pièces salées (froides)** : canapés réception gourmands, saveurs d’évasion, saveurs régionales et saveurs végétariennes, mini-clubs, mini-wraps et brochettes.',
  '- **1 cassolette chaude au choix** : risotto aux cèpes, ratatouille, bœuf bourguignon et riz, poêlée de champignons et asperges, risotto Saint-Jacques et crevettes sauce Chardonnay (+ 1 € par personne), ou cassolette avec croustillant de homard (+ 5 € par personne).',
  `- **2 mini-bouchées** : assortiment de 5 recettes (${RECETTES_BOUCHEES}).`,
  '- **6 pièces sucrées** : assortiment de macarons, douceurs pâtissières et petits fours.',
  '',
  '**INFOS CLÉS**',
  `- **Tarif** : ${eur(PRIX)} TTC par personne, ${MIN} personnes minimum.`,
  '- **Personnel et livraison** : en supplément.',
];

const SECTIONS = [
  { titre: '11 pièces salées (froides)', note: null, apres: null, paragraphes: [], items: [
    'Canapés réception gourmands',
    'Canapés saveurs d’évasion',
    'Canapés saveurs régionales',
    'Canapés saveurs végétariennes',
    'Mini-clubs, mini-wraps et brochettes',
  ] },
  { titre: '1 cassolette chaude au choix', note: null, apres: null, paragraphes: [], items: CASSOLETTES.map(([, l, s]) => s ? `${l} (+ ${s / 100} € par personne)` : l) },
  { titre: '2 mini-bouchées', note: null, apres: null, paragraphes: [], items: [
    `Assortiment de 5 recettes : ${RECETTES_BOUCHEES}`,
  ] },
  { titre: '6 pièces sucrées', note: null, apres: null, paragraphes: [], items: ['Assortiment de macarons, douceurs pâtissières et petits fours'] },
];

function fiche(now) {
  const f = {
    id: SLUG, slug: SLUG, rubrique: R, autresRubriques: [],
    titre: NOM, prixCents: PRIX, coutCents: Math.round(ACHAT_HT * 1.1), prixTexte: null, unite: 'personne', min: MIN, minimumTexte: `Minimum : ${MIN} personnes`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Cocktail dînatoire 20 pièces avec cassolette | Magnolia Traiteur',
    seoDescription: `Cocktail dînatoire de 20 pièces par personne : 11 salées, une cassolette chaude au choix, 2 mini-bouchées, 6 sucrées. ${eur(PRIX)} TTC/pers., dès ${MIN} personnes.`,
    sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [
      { id: 'cassolette', titre: 'Votre cassolette chaude', radio: true, liste: true, max: 1, exact: true, facultatif: false,
        aide: 'Une cassolette par personne, servie chaude. Risotto Saint-Jacques et crevettes : + 1 € par personne ; cassolette avec croustillant de homard : + 5 € par personne.',
        options: CASSOLETTES.map(([id, label, supCents]) => ({ id, label, supCents, coutCents: null })) },
    ],
    variantes: [], sections: SECTIONS.map(s => ({ ...s, items: [...s.items] })), details: [],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
    statut: 'visible', maison: true, tva: 10, regime: '', aCompleter: false,
    creeLe: now, createdAt: now, updatedAt: now,
  };
  /* allergènes d'après la composition (règle de prudence : dans le doute, on coche) */
  f.allergenes = AL.allergenesProbables(f);
  f.allergenesAuto = true;
  return f;
}

async function creerCocktailSignature(store) {
  if (await store.get('_migr/cocktailSignature1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (!avant || avant.prixCents == null) {
    const f = fiche(now);
    /* juste après le Grand Cocktail Magnolia dans l'ordre de la rubrique */
    const grand = await store.get('produits/grand-cocktail-magnolia');
    if (grand) f.ordres = { [R]: ordreDans(grand, R) + 0.5 };
    if (avant) {
      const deja = new Set(f.photos.map(x => x.src));
      f.photos.push(...(avant.photos || []).filter(x => x?.src && !deja.has(x.src)));
      Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now, ordres: { ...(avant.ordres || {}), ...(f.ordres || {}) } });
    }
    await store.set('produits/' + SLUG, f);
    cree = true;
  }
  await store.set('_migr/cocktailSignature1', { at: now, cree, complete: !!avant });
  return true;
}

/* 2e passage (Jean-Luc, 2026-12-09) : « le menu doit être à 20 pièces, pas 21 : on retire une pièce des 12 salées » (11 + 1 + 2 + 6)
   et la cassolette homard à + 5 € par personne. Textes, sections et choix repris de la fiche ci-dessus ; prix, photos et ordre gardés. */
async function corrigerCocktailSignature(store) {
  if (await store.get('_migr/cocktailSignature2')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const f = fiche(p.creeLe || new Date().toISOString());
    const champs = ['extrait', 'description', 'sousPhoto', 'sections', 'groupes', 'seoDescription', 'allergenes'];
    await store.set('produits/' + SLUG, { ...p, ...Object.fromEntries(champs.map(k => [k, f[k]])), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/cocktailSignature2', { at: new Date().toISOString(), corrige: !!p });
  return true;
}

/* 3e passage (Jean-Luc, 2026-12-09 : « la cassolette avec croustillant de homard va plutôt dans votre cassolette chaude ») :
   6e choix de la liste des cassolettes (+ 5 €/pers.) ; les 2 mini-bouchées = l'assortiment de 5 recettes, sans liste à choisir. */
async function homardDansCassolettes(store) {
  if (await store.get('_migr/cocktailSignature3')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const f = fiche(p.creeLe || new Date().toISOString());
    const champs = ['sousPhoto', 'sections', 'groupes', 'allergenes'];
    await store.set('produits/' + SLUG, { ...p, ...Object.fromEntries(champs.map(k => [k, f[k]])), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/cocktailSignature3', { at: new Date().toISOString(), corrige: !!p });
  return true;
}

/* 4e passage (2026-12-09) : les 2 photos de cassolettes en tête de galerie (la 1re = photo principale), les autres gardées à la suite */
async function photosCassolettes(store) {
  if (await store.get('_migr/cocktailSignature4')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const neuves = new Set(PHOTOS_CASSOLETTES.map(x => x.src));
    const photos = [...PHOTOS_CASSOLETTES.map(x => ({ ...x })), ...(p.photos || []).filter(x => x?.src && !neuves.has(x.src))];
    await store.set('produits/' + SLUG, { ...p, photos, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/cocktailSignature4', { at: new Date().toISOString() });
  return true;
}

module.exports = { PHOTOS_CASSOLETTES, photosCassolettes, homardDansCassolettes, corrigerCocktailSignature, SLUG, NOM, PRIX, ACHAT_HT, MIN, CASSOLETTES, fiche, creerCocktailSignature };
