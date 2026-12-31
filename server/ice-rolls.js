'use strict';
/* Stand de ice rolls, glaces roulées à la plancha froide (Jean-Luc, 2026-12-31) : « crée cette animation avec 4 photos dans la galerie,
   plus une belle photo… 990 € TTC jusqu'à 100 personnes, 2 h 30 de service, animateur compris, puis un supplément par personne que tu
   me calculeras… prix d'achat 300 € : la personne, un amortissement du stand et la matière première ».
   - Animations sucrées & desserts, section « Nos animations » (après le bissap).
   - Forfait 990 € TTC ; prix d'achat 300 € TTC (coutCents, 🔒 jamais montré au client).
   - Supplément calculé : 7,90 € TTC par personne au-delà de 100 (le forfait revient à 9,90 € par personne ; −20 % car le stand et
     le déplacement sont déjà payés). Choisi par tranches de 10, jusqu'à 150 personnes, 15 min de service en plus par tranche.
     Achat estimé 2 € TTC par personne : ~1,20 € de matière et de pot + 1 min 30 d'animateur à 26,40 € TTC de l'heure.
   - `personnes` sur chaque choix : capacité, lue par raisonsDevisManuel (pas de devis automatique si les invités sont plus nombreux).
   - Animateur compris : exclu de server/animateurs-animations.js.
   - Photos Pexels recadrées (sources dans data/credits-photos.md).
   Créée une fois (_migr/iceRolls1) ; une fiche du même nom avec un prix n'est jamais réécrite. */

const { ordreDans } = require('./catalogue');

const SLUG = 'stand-de-ice-rolls';
const NOM = 'Stand de ice rolls (glaces roulées, 2 h 30)';
const R = 'douceurs';
const PRIX = 99000, ACHAT = 30000;
const INCLUS = 100, MAX = 150, PAS = 10;
const SUP = 790, SUP_ACHAT = 200;

const P = '/site/c/ice-rolls/';
const PHOTOS = [
  { src: P + 'ice-rolls-mangue-coco.webp', alt: 'Pot de ice rolls coco et mangue, glaces roulées servies avec du coco râpé' },
  { src: P + 'ice-rolls-animateur-stand.webp', alt: 'Animateur qui prépare des glaces roulées sur la plaque froide de son stand' },
  { src: P + 'ice-rolls-roules-spatule.webp', alt: 'Rouleaux de glace aux fruits rouges formés à la spatule sur la plaque froide' },
  { src: P + 'ice-rolls-pot-fraise.webp', alt: 'Pot de ice rolls à la fraise garni devant l’invité' },
  { src: P + 'ice-rolls-coco.webp', alt: 'Quatre rouleaux de glace à la noix de coco dans un pot, avec la spatule' },
];

const EXTRAIT = `Des glaces roulées à la spatule sur une plaque glacée, préparées devant vos invités et servies en pot avec leurs toppings. Forfait 2 h 30 jusqu’à ${INCLUS} personnes, animateur compris.`;

const SOUS_PHOTO = [
  '**QU’EST-CE QUE LES ICE ROLLS ?**',
  'Une idée gourmande venue de **Thaïlande** : la crème liquide est versée sur une plaque très froide, mélangée à des fruits ou à des biscuits, étalée en fine couche, puis raclée à la spatule pour former de jolis **rouleaux de glace**.', '',
  '**L’ANIMATION**',
  'Pendant **2 h 30**, notre animateur ou animatrice prépare les glaces à la minute, sous les yeux de vos invités. Chacun repart avec son pot et ses toppings. Un vrai spectacle pour un anniversaire, un mariage ou une soirée d’entreprise.', '',
  '**CE QUI EST COMPRIS**',
  '- **Le stand** et sa plaque froide, installation et rangement compris',
  '- **Un animateur ou une animatrice** pendant 2 h 30 de service',
  `- **Une glace roulée par invité**, jusqu’à ${INCLUS} personnes`,
  '- **Les parfums** à choisir avec nous : fraise, mangue, coco, vanille, Oreo, Nutella…',
  '- **Les toppings**, les pots et les cuillères', '',
  '**INFOS CLÉS**',
  `- **Tarif** : 990 € TTC le forfait, jusqu’à ${INCLUS} personnes.`,
  `- **Personne supplémentaire** : 7,90 € TTC, jusqu’à ${MAX} personnes. Le service est prolongé de 15 minutes par tranche de ${PAS} personnes.`,
  `- **Plus de ${MAX} personnes** : contactez-nous, nous prévoyons un deuxième stand.`,
  '- **À prévoir sur place** : une prise électrique 16 A et environ 4 m², de préférence à l’abri du soleil.',
  '- **Livraison** : en supplément selon la distance.',
];

const INVITES = {
  id: 'invites', titre: 'Nombre de personnes', singulier: 'choix', radio: true, liste: true, max: 1, exact: true, facultatif: false, mode: null,
  options: Array.from({ length: (MAX - INCLUS) / PAS + 1 }, (_, i) => {
    const n = i * PAS;
    return { id: 'p' + (INCLUS + n), label: n ? `Jusqu’à ${INCLUS + n} personnes` : `Jusqu’à ${INCLUS} personnes (forfait)`, supCents: n * SUP, coutCents: n * SUP_ACHAT, personnes: INCLUS + n };
  }),
};

function fiche(now) {
  return {
    id: SLUG, slug: SLUG, rubrique: R, autresRubriques: [], rangement: 'animations', rangements: { [R]: 'animations' },
    titre: NOM, prixCents: PRIX, coutCents: ACHAT, prixTexte: null, prixAffiche: null, unite: 'forfait', min: 1,
    minimumTexte: `Forfait jusqu’à ${INCLUS} personnes, animateur compris`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Stand de ice rolls, glaces roulées | Magnolia Traiteur',
    seoDescription: 'Animation ice rolls : glaces roulées préparées devant vos invités, 2 h 30, animateur compris. 990 € TTC jusqu’à 100 personnes.',
    sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [{ ...INVITES, options: INVITES.options.map(o => ({ ...o })) }], variantes: [], sections: [], details: [],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
    statut: 'visible', maison: true, tva: 10, regime: '', aCompleter: false,
    allergenes: ['Lait', 'Gluten', 'Soja', 'Fruits à coque'], allergenesAuto: false, /* crème, Oreo, Nutella */
    creeLe: now, createdAt: now, updatedAt: now,
  };
}

async function creerIceRolls(store) {
  if (await store.get('_migr/iceRolls1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  const cree = !avant || avant.prixCents == null;
  if (cree) {
    const f = fiche(now), bissap = await store.get('produits/animation-bissap');
    if (bissap) f.ordres = { [R]: ordreDans(bissap, R) + 0.1 };
    if (avant) Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now, ordres: { ...(avant.ordres || {}), ...(f.ordres || {}) } });
    await store.set('produits/' + SLUG, f);
  }
  await store.set('_migr/iceRolls1', { at: now, cree });
  return cree;
}

/* capacité choisie (forfaits × personnes), ou null si le produit n'a pas de choix avec capacité */
function capacite(p, l) {
  for (const g of p?.groupes || []) {
    const o = (g.options || []).find(x => (l.choix?.[g.id] || []).includes(x.id));
    const n = o && (+o.personnes || (p.slug === SLUG && +String(o.id).slice(1))); /* le back-office peut perdre `personnes` en réenregistrant la fiche */
    if (n > 0) return n * (Number(l.qte) || 0);
  }
  return null;
}

module.exports = { SLUG, NOM, PRIX, ACHAT, SUP, SUP_ACHAT, PHOTOS, INVITES, fiche, creerIceRolls, capacite };
