'use strict';
/* Mini cassolettes gourmandes (Jean-Luc, 2026-12-24) : fiche reprise de son ancien Teamleader (texte, 9 recettes, prix).
   - Rubrique Cocktails & buffets français ; portion individuelle de 100 g, vendue à la pièce.
   - Vente 4,90 € HT = 5,39 € TTC (TVA 10 %) ; achat 3,00 € HT = 3,30 € TTC, stocké TTC (coutCents), 🔒 jamais montré au client.
   - Minimum 5 pièces, et 5 par recette choisie (règle des produits à l'unité). Le client répartit ses cassolettes entre les recettes.
   - Risotto Saint-Jacques et crevettes : + 1 € lu TTC, comme dans le Cocktail Signature ; son prix d'achat en plus n'est pas connu.
   - Photos : vraies photos Pexels recadrées et copiées dans le site, sources dans data/credits-photos.md.
   Créée une fois (_migr/miniCassolettes1) ; une fiche du même nom avec un prix n'est jamais réécrite. */

const AL = require('./allergenes');

const SLUG = 'mini-cassolettes-gourmandes';
const NOM = 'Mini cassolettes gourmandes';
const R = 'cocktails-buffets';
const TVA = 10;
const PRIX = 539;
const ACHAT = 330;
const MIN = 5;
const SUP_SAINT_JACQUES = 100;

const DOSSIER = '/site/c/mini-cassolettes/';
const PHOTOS = [
  { src: DOSSIER + 'mini-cassolettes-plateau-bois.webp', alt: 'Mini cassolettes chaudes en porcelaine servies sur un plateau en bois' },
  { src: DOSSIER + 'mini-cassolettes-riz-gambas.webp', alt: 'Plateau de mini cassolettes de riz safrané et gambas' },
  { src: DOSSIER + 'cassolettes-cuivre-boeuf-gratin.webp', alt: 'Petites cassolettes en cuivre : bœuf mijoté et gratin' },
  { src: DOSSIER + 'mini-cassolettes-plateau-serveur.webp', alt: 'Mini cassolettes et verrines présentées au plateau par un serveur' },
  { src: DOSSIER + 'portions-individuelles-serveur.webp', alt: 'Portions individuelles servies au plateau lors d’une réception' },
];

const RECETTES = [
  ['risotto-cepes', 'Risotto aux cèpes'],
  ['paella', 'Paëlla'],
  ['ratatouille', 'Ratatouille'],
  ['colombo-poulet', 'Riz colombo de poulet'],
  ['bourguignon-riz', 'Bœuf bourguignon, riz blanc'],
  ['risotto-saint-jacques', 'Risotto Saint-Jacques et crevettes, sauce Chardonnay', SUP_SAINT_JACQUES],
  ['salades-pates', 'Variété de salades de pâtes'],
  ['champignons-asperges', 'Poêlée de champignons et asperges'],
  ['rougail-saucisses', 'Riz saucisses rougail'],
];

const EXTRAIT = 'Une touche de gourmandise en format individuel (100 g) : 9 recettes au choix, dès 5 pièces.';
const SOUS_PHOTO = [
  'Nos mini cassolettes sont idéales pour vos cocktails, buffets, mariages, anniversaires et événements professionnels. Servies en portions individuelles, elles allient convivialité, générosité et saveurs authentiques.',
  '',
  '**NOS SUGGESTIONS**',
  ...RECETTES.map(([, l, sup]) => `- ${l}${sup ? ' (supplément de 1 € par cassolette)' : ''}`),
  '',
  '**INFOS CLÉS**',
  '- **Portion** : 100 g par cassolette.',
  '- **Tarif** : 5,39 € TTC la cassolette.',
  `- **Minimum** : ${MIN} cassolettes, et ${MIN} par recette choisie.`,
  '- **Personnel et livraison** : en supplément.',
];

function fiche(now) {
  const f = {
    id: SLUG, slug: SLUG, rubrique: R, autresRubriques: [],
    titre: NOM, prixCents: PRIX, coutCents: ACHAT, prixTexte: null, unite: 'pièce', min: MIN, minimumTexte: `Minimum ${MIN} pièces`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Mini cassolettes pour cocktail | Magnolia Traiteur',
    seoDescription: `Mini cassolettes de 100 g pour cocktails et buffets : risotto, paëlla, bœuf bourguignon… 5,39 € TTC la pièce, dès ${MIN} pièces.`,
    sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [{
      id: 'recettes', titre: 'Vos recettes', singulier: 'recette', unite: 'cassolette', mode: 'quantites', alUnite: true,
      minParVariete: MIN, facultatif: false, max: null, exact: false,
      aide: `Répartissez vos cassolettes entre les recettes : au moins ${MIN} par recette choisie.`,
      options: RECETTES.map(([id, label, supCents = 0]) => ({ id, label, supCents, coutCents: null, ...(supCents ? { unite: 'cassolette' } : {}) })),
    }],
    variantes: [], sections: [], details: [],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
    statut: 'visible', maison: true, tva: TVA, regime: '', aCompleter: false,
    creeLe: now, createdAt: now, updatedAt: now,
  };
  f.allergenes = AL.allergenesProbables(f);
  f.allergenesAuto = true;
  return f;
}

async function creerMiniCassolettes(store) {
  if (await store.get('_migr/miniCassolettes1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (!avant || avant.prixCents == null) {
    const f = fiche(now);
    if (avant) {
      f.photos.push(...(avant.photos || []).filter(x => x?.src));
      Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now, ordres: avant.ordres });
    }
    await store.set('produits/' + SLUG, f);
    cree = true;
  }
  await store.set('_migr/miniCassolettes1', { at: now, cree });
  return true;
}

module.exports = { SLUG, NOM, PRIX, ACHAT, MIN, RECETTES, fiche, creerMiniCassolettes };
