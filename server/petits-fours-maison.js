'use strict';
/* Petits fours sucrés faits maison (Jean-Luc, 2026-12-12) : « une fiche dans la partie sucré et dessert pour des petits fours sucrés
   faits maison, vendus à l'unité, avec un minimum de 20 pièces. Tarif de vente 4,90 € et prix d'achat 2,90 € ».
   - Rubrique Animations sucrées & desserts (douceurs), section « Nos desserts », juste après le coffret « Petits fours sucrés ».
   - Vente 3,50 € TTC la pièce (4,90 € au départ) (TVA 10 %), quantité de départ = minimum = 20 pièces.
   - Prix d'achat : 2,90 € lu HT (le back-office saisit les prix d'achat en HT) → stocké TTC comme toutes les fiches (coutCents) :
     2,90 × 1,10 = 3,19 € TTC. 🔒 jamais montré au client.
   - Photo principale = photo envoyée par Jean-Luc (assortiment sur fond blanc) ; photos complémentaires : vraies photos libres Pexels
     (sources dans data/credits-photos.md), sans texte ni logo.
   Créé une fois (_migr/petitsFoursMaison1) ; une fiche vide du même nom est complétée, une fiche avec un prix n'est jamais réécrite. */

const { ordreDans } = require('./catalogue');

const SLUG = 'petits-fours-sucres-faits-maison';
const NOM = 'Petits fours sucrés faits maison';
const R = 'douceurs';
const PRIX = 350;                       /* 3,50 € TTC la pièce (Jean-Luc, 2026-12-12 après-midi ; d'abord 4,90 €) */
const TVA = 10;
const ACHAT_HT = 250;                   /* 2,50 € HT la pièce (d'abord 2,90 €) */
const ACHAT = Math.round(ACHAT_HT * (1 + TVA / 100)); /* 275 = 2,75 € TTC */
const MIN = 20;

const px = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1600`;
const PHOTOS = [
  { src: '/site/c/petits-fours-maison/assortiment-petits-fours-maison.webp', alt: 'Assortiment de petits fours sucrés faits maison : choux, tartelettes, mini-entremets et moelleux décorés' },
  { src: px(19075623), alt: 'Mini-tartelettes aux fraises, aux framboises et aux fruits rouges sur un plateau de service' },
  { src: px(33997744), alt: 'Mini-tartelettes au citron meringuées' },
  { src: px(37037685), alt: 'Verrines de tiramisu au café saupoudrées de cacao' },
  { src: px(16402067), alt: 'Paris-Brest à la crème pralinée, saupoudré de sucre glace' },
  { src: px(27950432), alt: 'Petits carrés sur biscuit : chocolat, pistache, amandes et sucre glace' },
];

const EXTRAIT = 'Mini-éclairs, tartelettes, Paris-Brest, verrines, brownies : nos petits fours maison, dès 20 pièces.';
const SOUS_PHOTO = [
  'De vraies pâtisseries en format bouchée, préparées dans notre laboratoire. Parfaits en fin de cocktail, avec le café d’un séminaire ou sur un buffet de mariage.',
  '',
  '**NOS PETITS FOURS**',
  '- **Verrine panna cotta** : framboise ou mangue-coco.',
  '- **Verrine tiramisu** au café.',
  '- **Mini éclair** au chocolat ou au café.',
  '- **Mini Paris-Brest**.',
  '- **Tartelette** framboise, fraise ou citron.',
  '- **Mini brownie** au caramel.',
  '- **Moelleux**.',
  '- **Petit carré sur biscuit**.',
  '',
  '**INFOS CLÉS**',
  '- **Tarif** : 3,50 € TTC la pièce.',
  `- **Minimum** : ${MIN} pièces, puis à la pièce.`,
  '- **Quantité conseillée** : 2 à 3 pièces par personne en fin de cocktail, 4 à 6 pour un buffet tout sucré.',
  '- **Présentation** : livrés prêts à servir, sur plateaux.',
  '- **Livraison** : en supplément.',
];

function fiche(now) {
  return {
    id: SLUG, slug: SLUG, rubrique: R, autresRubriques: [], rangement: 'desserts', rangements: { [R]: 'desserts' },
    titre: NOM, prixCents: PRIX, coutCents: ACHAT, prixTexte: null, unite: 'pièce', min: MIN, minimumTexte: `Minimum ${MIN} pièces`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Petits fours sucrés faits maison | Magnolia Traiteur',
    seoDescription: `Petits fours sucrés faits maison : mini-éclairs, tartelettes, Paris-Brest, verrines. 3,50 € TTC la pièce, dès ${MIN} pièces. Livraison 7 j/7 en Île-de-France.`,
    sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [], variantes: [], sections: [], details: [],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
    statut: 'visible', maison: true, tva: TVA, regime: '', aCompleter: false,
    allergenes: ['Gluten', 'Œufs', 'Lait', 'Fruits à coque'], allergenesAuto: false,
    creeLe: now, createdAt: now, updatedAt: now,
  };
}

async function creerPetitsFoursMaison(store) {
  if (await store.get('_migr/petitsFoursMaison1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (!avant || avant.prixCents == null) {
    const f = fiche(now);
    const coffret = await store.get('produits/petits-fours-sucres');
    if (coffret) f.ordres = { [R]: ordreDans(coffret, R) + 0.5 };
    if (avant) {
      const deja = new Set(f.photos.map(x => x.src));
      f.photos.push(...(avant.photos || []).filter(x => x?.src && !deja.has(x.src)));
      Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now, ordres: { ...(avant.ordres || {}), ...(f.ordres || {}) } });
    }
    await store.set('produits/' + SLUG, f);
    cree = true;
  }
  await store.set('_migr/petitsFoursMaison1', { at: now, cree, complete: !!avant });
  return true;
}

/* Nouveau prix (Jean-Luc, 2026-12-12 13 h 20) : 3,50 € TTC la pièce, achat 2,50 € HT ; minimum 20 inchangé. Une fois. */
async function prixPetitsFoursMaison2(store) {
  if (await store.get('_migr/petitsFoursMaison2')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const txt = t => String(t).replace(/4,90 € TTC la pièce/g, '3,50 € TTC la pièce');
    await store.set('produits/' + SLUG, { ...p, prixCents: PRIX, coutCents: ACHAT,
      sousPhoto: (p.sousPhoto || []).map(txt), seoDescription: txt(p.seoDescription || ''), extrait: txt(p.extrait || ''),
      description: (p.description || []).map(txt), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/petitsFoursMaison2', { at: new Date().toISOString(), trouve: !!p });
  return true;
}

module.exports = { SLUG, NOM, PRIX, ACHAT, MIN, fiche, creerPetitsFoursMaison, prixPetitsFoursMaison2 };
