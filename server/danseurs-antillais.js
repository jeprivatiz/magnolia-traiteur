'use strict';
/* Danseurs antillais (Jean-Luc, 2026-12-21) : « crée-moi dans notre catalogue une fiche animation musicale danseur antillais…
   Session de 30 minutes et 60 minutes… les gens sont habillés en tenue typique… son et musique fournis… dans le catalogue spectacle.
   Ils peuvent avoir 2, 3, 4, 5, 6 personnes comme ils veulent, mais le prix de la personne pour 30 minutes c'est 150 €.
   Et pour l'heure c'est 120 € par personne. » + prix d'achat = prix de vente − 40 %.
   - Rubrique Musique & spectacles, section « Spectacles » (après le Tarot).
   - Prix au danseur (unité « danseur », 2 minimum, 6 au plus écrit dans les textes) : 1 heure = 120 € TTC le danseur (prix de base),
     30 minutes = 150 € TTC le danseur (choix « Durée », +30 €, coché par défaut). Prix lus tels que dictés.
   - Prix d'achat (coutCents, TTC, 🔒 jamais montré) = vente − 40 % : 72 € (1 h) et 90 € (30 min, +18 €).
   - La troupe n'est jamais nommée (fournisseur à saisir au back-office ; dépôt public).
   - Photos : vraies photos Pexels (licence Pexels), copies locales recadrées, sans texte ni logo :
     33509410 (danseuse en madras et chapeau de paille, carnaval caribéen), 36087601 (danseuse qui danse en tenue traditionnelle,
     Limón). Pas de vidéo libre de vrais danseurs antillais en soirée trouvée (Pexels n'a que des carnavals d'autres pays).
   Créée une fois (_migr/danseursAntillais1) ; une fiche du même nom avec un prix n'est jamais réécrite. */

const { ordreDans } = require('./catalogue');

const SLUG = 'danseurs-antillais';
const NOM = 'Danseurs et danseuses antillais';
const R = 'musique-animations';
const PRIX_1H = 12000;      /* 120 € TTC par danseur pour 1 heure */
const PRIX_30 = 15000;      /* 150 € TTC par danseur pour 30 minutes */
const MIN = 2;
const MAX = 6;
const ACHAT = c => Math.round(c * 0.6); /* vente − 40 % */

const PHOTOS = [
  { src: '/site/c/musique/danseuse-antillaise-madras.webp', alt: 'Danseuse antillaise en madras et chapeau de paille traditionnel' },
  { src: '/site/c/musique/danseuse-caraibes-tenue-traditionnelle.webp', alt: 'Danseuse caribéenne souriante en tenue traditionnelle colorée' },
];

const EXTRAIT = 'Un show de danses antillaises par nos danseurs et danseuses en tenue traditionnelle madras, son et musique fournis : 30 minutes ou 1 heure, de 2 à 6 artistes.';

const SOUS_PHOTO = [
  'Biguine, mazurka créole, zouk et gwo ka : nos danseurs et danseuses font souffler un air des Antilles sur votre soirée, et finissent par entraîner vos invités sur la piste.',
  '',
  '**LE SPECTACLE**',
  '- **En tenue traditionnelle** : robes et foulards en madras, chemises assorties.',
  '- **Son et musique fournis** : nos artistes arrivent avec leur sonorisation.',
  '- **Show de 30 minutes** ou **1 heure** avec un moment d’initiation pour vos invités.',
  '- **De 2 à 6 danseurs et danseuses**, selon la taille de votre événement.',
  '',
  '**TARIF PAR DANSEUR**',
  '- **30 minutes : 150 € TTC** par danseur ou danseuse.',
  '- **1 heure : 120 € TTC** par danseur ou danseuse.',
  `- **${MIN} artistes minimum**, ${MAX} au plus.`,
  '',
  '**POUR QUELS ÉVÉNEMENTS ?**',
  '- Anniversaire, mariage, soirée d’entreprise, soirée antillaise ou buffet créole.',
  '- **À prévoir sur place** : un espace dégagé pour danser et une prise électrique.',
];

const DUREE = { id: 'duree', titre: 'Durée du spectacle', radio: true, max: 1, exact: true, options: [
  { id: '30min', label: '30 minutes (150 € TTC par danseur)', supCents: PRIX_30 - PRIX_1H, coutCents: ACHAT(PRIX_30) - ACHAT(PRIX_1H) },
  { id: '1h', label: '1 heure (120 € TTC par danseur)', supCents: 0, coutCents: 0 },
] };

function fiche(now) {
  return {
    id: SLUG, slug: SLUG, rubrique: R, autresRubriques: [], sous: '', autresSous: [], rangement: 'spectacles', rangements: { [R]: 'spectacles' },
    titre: NOM, prixCents: PRIX_1H, coutCents: ACHAT(PRIX_1H), fournisseurs: [], prixTexte: null, prixAffiche: null, unite: 'danseur', min: MIN,
    minimumTexte: `De ${MIN} à ${MAX} danseurs et danseuses`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Danseurs antillais pour vos événements | Magnolia Traiteur',
    seoDescription: 'Show de danses antillaises en tenue madras, son et musique fournis : 30 min (150 € TTC) ou 1 h (120 € TTC) par danseur, de 2 à 6 artistes.',
    sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [{ ...DUREE, options: DUREE.options.map(o => ({ ...o })) }], variantes: [], sections: [], details: [],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
    statut: 'visible', maison: false, tva: 20, regime: '', aCompleter: false,
    allergenes: [], allergenesAuto: false, sansAllergene: true,
    creeLe: now, createdAt: now, updatedAt: now,
  };
}

async function creerDanseursAntillais(store) {
  if (await store.get('_migr/danseursAntillais1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (!avant || avant.prixCents == null) {
    const f = fiche(now);
    const tarot = await store.get('produits/tarot');
    if (tarot) { f.ordre = (+tarot.ordre || 900) + 0.6; f.ordres = { [R]: ordreDans(tarot, R) + 0.6 }; }
    if (avant) Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now, ordres: { ...(avant.ordres || {}), ...(f.ordres || {}) } });
    await store.set('produits/' + SLUG, f);
    cree = true;
  }
  await store.set('_migr/danseursAntillais1', { at: now, cree });
  return true;
}

/* Photos envoyées par Jean-Luc (2026-12-21, « rajoute ces photos dans la galerie ») : vrais danseurs en madras, placées EN TÊTE
   de la galerie (plus parlantes que les photos de banque, gardées ensuite). Une fois (_migr/danseursPhotos2) ; les photos
   ajoutées au back-office entre-temps sont gardées. */
const PHOTOS_JL = [
  { src: '/site/c/musique/danseuses-antillaises-madras-duo.webp', alt: 'Deux danseuses antillaises en robes madras à volants' },
  { src: '/site/c/musique/danseuses-antillaises-musiciens-soiree.webp', alt: 'Danseuses antillaises en madras et leurs musiciens lors d’une soirée' },
  { src: '/site/c/musique/danseuse-antillaise-madras-jupe.webp', alt: 'Danseuse antillaise qui fait tourner sa jupe en madras' },
  { src: '/site/c/musique/danseurs-antillais-madras-plein-air.webp', alt: 'Danseurs antillais en madras et chapeaux de paille' },
];
async function photosDanseurs2(store) {
  if (await store.get('_migr/danseursPhotos2')) return false;
  const p = await store.get('produits/' + SLUG);
  let fait = false;
  if (p) {
    const deja = new Set(PHOTOS_JL.map(x => x.src));
    const autres = (p.photos || []).filter(x => x && !deja.has(x.src || x));
    await store.set('produits/' + SLUG, { ...p, photos: [...PHOTOS_JL.map(x => ({ ...x })), ...autres], updatedAt: new Date().toISOString() });
    fait = true;
  }
  await store.set('_migr/danseursPhotos2', { at: new Date().toISOString(), fait });
  return true;
}

module.exports = { SLUG, NOM, PRIX_1H, PRIX_30, MIN, MAX, ACHAT, PHOTOS_JL, fiche, creerDanseursAntillais, photosDanseurs2 };
