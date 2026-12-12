'use strict';
/* Plateaux repas en bols kraft (Jean-Luc, 2026-12-07) : fini les plateaux « à compartiments » (trop cantine).
   Entrée en bol kraft de 500 ml, viande ou poisson en 500 ml, accompagnement (300 g) en 750 ml, dessert en barquette
   kraft rectangulaire d'environ 750 ml (pour les parts de tarte), couvercles transparents ; le tout réuni dans un sac
   ou plateau kraft au logo, avec couverts, serviette et carte du menu (effet coffret). Bols pas encore achetés : rien
   sur les marques. Prix inchangés.
   - Textes des fiches (« Livré dans un plateau individuel fermé, avec … » et mention micro-ondes) réécrits une fois.
   - Une photo d'exemple de bol kraft ajoutée à la fin de la galerie de chaque plateau (Pexels, data/credits-photos-bols-kraft.md).
   - Fiches techniques des plateaux (back-office) : « compartiment » / « barquette micro-ondable » → bols kraft.
   Les plateaux japonais (sushis) gardent leur plateau. */

const DOSSIER = '/site/c/plateaux-repas/bols-kraft/';
const PHOTOS = {
  plat: { src: DOSSIER + 'bol-kraft-plat-boeuf-riz.webp', alt: 'Exemple de présentation : plat chaud et riz dans un bol kraft' },
  poulet: { src: DOSSIER + 'bol-kraft-plat-poulet-riz.webp', alt: 'Bol kraft de poulet sauté aux poivrons et riz' },
  salade: { src: DOSSIER + 'bol-kraft-salade.webp', alt: 'Exemple de présentation : salade composée dans un bol kraft' },
  sac: { src: DOSSIER + 'sac-kraft-bol-magnolia.webp', alt: 'Bol kraft à couvercle transparent devant un sac kraft à l’autocollant Magnolia Traiteur' },
};

/* « Livré dans … avec » : la suite de la phrase (couverts, serviette, pain…) est gardée telle quelle */
const AVANT_LIVRE = 'Livré dans un plateau individuel fermé, avec ';
const LIVRE_BOLS = 'Livré dans des bols kraft à couvercle transparent (dessert en barquette kraft), avec la carte du menu, ';
const ANCIENNE_MENTION = 'Produits livrés en barquettes micro-ondables, 2 minutes de chauffe pour les plats';

/* photos génériques de plateaux à compartiments (pas une photo du plat) */
const COMPARTIMENTS = /\/plateaux-repas\/(tradition-francaise-v3|plateau-du-jour)\.webp$/;
const exclu =slug => /japon|sushi|tokyo|sakura|kyoto|osaka/i.test(slug);

/* phrase d'un texte de fiche → version bols kraft */
function versBols(t) {
  if (typeof t !== 'string') return t;
  const PR = require('./plateaux-repas');
  return t
    .split(AVANT_LIVRE).join(LIVRE_BOLS)
    .split(ANCIENNE_MENTION).join(PR.MENTION_MICRO_ONDES)
    .replace(/en barquette qui passe au micro-ondes/g, 'en bol kraft qui passe au micro-ondes')
    .replace(/dans une barquette qui passe au micro-ondes/g, 'dans un bol kraft qui passe au micro-ondes')
    .replace(/en barquette prévue pour/g, 'en bol kraft prévu pour');
}

/* consignes des fiches techniques (cuisine) */
function versBolsCuisine(t) {
  if (typeof t !== 'string') return t;
  return versBols(t)
    .replace(/Dresser chaque élément dans son compartiment/g, 'Dresser chaque élément dans son bol kraft (entrée 500 ml, plat 500 ml, accompagnement 750 ml), le dessert en barquette kraft')
    .replace(/dans son compartiment/g, 'dans son bol kraft')
    .replace(/dans leurs compartiments ou ramequins fermés/g, 'dans leurs bols kraft ou ramequins fermés')
    .replace(/dans la barquette micro-ondable/g, 'dans le bol kraft micro-ondable')
    .replace(/barquette du plat 2 minutes au micro-ondes, couvercle entrouvert/g, 'bol du plat 2 minutes au micro-ondes, couvercle retiré')
    .replace(/barquette des dim sum 2 minutes au micro-ondes, couvercle entrouvert/g, 'bol des dim sum 2 minutes au micro-ondes, couvercle retiré');
}
function profond(v, f) {
  if (typeof v === 'string') return f(v);
  if (Array.isArray(v)) return v.map(x => profond(x, f));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, profond(x, f)]));
  return v;
}

async function bolsKraft(store) {
  if (await store.get('_migr/plateauxBolsKraft')) return false;
  const FM = require('./plateaux-froids-monde'), now = new Date().toISOString(), faits = [];
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || !/^plateau-repas-/.test(id) || exclu(id)) continue;
    const sousPhoto = (p.sousPhoto || []).map(versBols);
    const description = versBols(p.description);
    const ph = (FM.vegeDe(p) || FM.veganDe(p)) ? PHOTOS.salade : id === 'plateau-repas-du-jour' ? PHOTOS.poulet : PHOTOS.plat; /* plateau de la semaine = volaille */
    /* les photos génériques de plateau à compartiments (plateau kraft à boîtes noires, plateau noir) sont retirées :
       le bol kraft passe en tête ; sinon il s'ajoute à la fin, après les vraies photos des plats */
    const avant = (p.photos || []).slice();
    let photos = avant.filter(x => !COMPARTIMENTS.test(String(x.src || '')));
    if (!photos.some(x => String(x.src || '').startsWith(DOSSIER))) {
      if (!photos.length || id === 'plateau-repas-du-jour') photos.unshift({ ...ph });
      else photos.push({ ...ph });
    }
    await store.set('produits/' + id, { ...p, sousPhoto, ...(p.description != null ? { description } : {}), photos, photosAvantBols: avant, updatedAt: now });
    faits.push(id);
  }
  for (const { id, data: f } of await store.list('fichesTechniques')) {
    if (!f || !/^plateau-repas-/.test(id) || exclu(id)) continue;
    await store.set('fichesTechniques/' + id, profond(f, versBolsCuisine));
  }
  await store.set('_migr/plateauxBolsKraft', { at: now, faits });
  return faits.length > 0;
}

module.exports = { bolsKraft, versBols, versBolsCuisine, PHOTOS, LIVRE_BOLS, AVANT_LIVRE, ANCIENNE_MENTION };

/* Le plateau de la semaine (plateau-repas-du-jour) : photo envoyée par Jean-Luc (2026-12-07) en tête de la fiche :
   poulet colombo et riz dans un bol kraft, salade de fruits, part de tarte, couverts en bois. Une fois. */
const PHOTO_SEMAINE = { src: DOSSIER + 'plateau-semaine-colombo-bol-kraft.webp', alt: 'Plateau repas Magnolia en bols kraft : poulet colombo et riz, salade de fruits frais et part de tarte, couverts en bois' };
async function photoSemaine(store) {
  if (await store.get('_migr/plateauSemaineBolKraft')) return false;
  const id = 'plateau-repas-du-jour', p = await store.get('produits/' + id);
  if (p) {
    const photos = [{ ...PHOTO_SEMAINE }, ...(p.photos || []).filter(x => x.src !== PHOTO_SEMAINE.src && x.src !== PHOTOS.poulet.src)];
    await store.set('produits/' + id, { ...p, photos, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauSemaineBolKraft', { at: new Date().toISOString() });
  return !!p;
}
module.exports.photoSemaine = photoSemaine;
module.exports.PHOTO_SEMAINE = PHOTO_SEMAINE;

/* 2026-12-08 : nouvelle photo de Jean-Luc pour le plateau du jour, conforme au menu (quiche, suprême de volaille
   sauce champignons + flan de légumes, brie, tarte fine aux pommes, pain, canette). Remplace la photo colombo. Une fois. */
const PHOTO_JOUR = { src: DOSSIER + 'plateau-du-jour-volaille-bol-kraft.webp', alt: 'Plateau repas Magnolia en bols kraft : quiche et salade, suprême de volaille sauce champignons et flan de légumes, brie, tarte fine aux pommes, pain' };
async function photoJourVolaille(store) {
  if (await store.get('_migr/plateauJourVolaille')) return false;
  const id = 'plateau-repas-du-jour', p = await store.get('produits/' + id);
  if (p) {
    const photos = [{ ...PHOTO_JOUR }, ...(p.photos || []).filter(x => ![PHOTO_JOUR.src, PHOTO_SEMAINE.src, PHOTOS.poulet.src].includes(x.src))];
    await store.set('produits/' + id, { ...p, photos, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauJourVolaille', { at: new Date().toISOString() });
  return !!p;
}
module.exports.photoJourVolaille = photoJourVolaille;
module.exports.PHOTO_JOUR = PHOTO_JOUR;

/* Jean-Luc (2026-12-08) : « on n'a pas de coffret kraft Magnolia… on oublie l'histoire du sac » : plus de « coffret kraft Magnolia »
   dans les textes des fiches (« …, avec la carte du menu, couverts… ») ; la photo de salade en barquette devient une salade en bol
   kraft rond (Pexels 5112561). Une fois. */
const COFFRET = /,? ?le tout (?:est )?réuni dans un coffret kraft Magnolia,? avec /g;
const PHOTO_BARQUETTE = DOSSIER + 'barquette-kraft-salade.webp';
const sansCoffretT = x => typeof x === 'string' ? x.replace(COFFRET, ', avec ') : Array.isArray(x) ? x.map(sansCoffretT) : x;
async function sansCoffret(store) {
  if (await store.get('_migr/plateauxSansCoffret')) return false;
  const now = new Date().toISOString(); let n = 0;
  for (const { id, data: p } of await store.list('produits')) {
    const avant = JSON.stringify([p.sousPhoto, p.description, p.extrait, p.photos]);
    if (!/coffret kraft Magnolia|barquette-kraft-salade/.test(avant)) continue;
    const photos = (p.photos || []).map(ph => ph && ph.src === PHOTO_BARQUETTE ? { ...PHOTOS.salade } : ph);
    await store.set('produits/' + id, { ...p, sousPhoto: sansCoffretT(p.sousPhoto), description: sansCoffretT(p.description), extrait: sansCoffretT(p.extrait), photos, updatedAt: now });
    n++;
  }
  await store.set('_migr/plateauxSansCoffret', { at: now, n });
  return n > 0;
}
module.exports.sansCoffret = sansCoffret;
module.exports.sansCoffretT = sansCoffretT;

/* Jean-Luc (2026-12-12) : sa photo Gemini du Plateau Montmartre (œufs mimosa et carottes, salade de quinoa-patate douce-
   pois chiches-avocat-chèvre, comté, mousse au chocolat, pain, couverts en bois) devient la 1re photo de la fiche et
   remplace la photo provisoire (salade en bol kraft). Une fois. */
const PHOTO_MONTMARTRE = { src: DOSSIER + 'plateau-montmartre-bol-kraft.webp', alt: 'Plateau Montmartre en bols kraft : œufs mimosa et carottes râpées, salade de quinoa, patate douce, pois chiches, avocat et chèvre frais, comté, mousse au chocolat, pain' };
async function photoMontmartre(store) {
  if (await store.get('_migr/photoMontmartre1')) return false;
  const id = 'plateau-repas-montmartre', p = await store.get('produits/' + id);
  if (p) {
    const photos = [{ ...PHOTO_MONTMARTRE }, ...(p.photos || []).filter(x => x && ![PHOTO_MONTMARTRE.src, PHOTOS.salade.src].includes(x.src))];
    await store.set('produits/' + id, { ...p, photos, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/photoMontmartre1', { at: new Date().toISOString() });
  return !!p;
}
module.exports.photoMontmartre = photoMontmartre;
module.exports.PHOTO_MONTMARTRE = PHOTO_MONTMARTRE;
