'use strict';
/* Mini bagels au saumon (Jean-Luc, 2026-12-28) : 0,90 € TTC la pièce, prix d'achat 0,50 € TTC (coutCents, 🔒 jamais montré au client).
   - Rubrique Cocktails & buffets français, vendus à la pièce, minimum 5 (règle des produits à l'unité).
   - 1re photo : celle de sa médiathèque (déjà sur le Cocktail Premium) ; les autres : Pexels, sources dans data/credits-photos.md.
   Créée une fois (_migr/miniBagelsSaumon1) ; une fiche du même nom avec un prix n'est jamais réécrite. */

const SLUG = 'mini-bagels-au-saumon';
const NOM = 'Mini bagels au saumon fumé';
const PRIX = 90;
const ACHAT = 50;
const MIN = 5;

const DOSSIER = '/site/c/mini-bagels/';
const PHOTOS = [
  { src: '/media/mini-bagel-display-on-marble-stands-r2wehu.webp', alt: 'Mini bagels au saumon fumé présentés sur un buffet de réception' },
  { src: DOSSIER + 'bagels-saumon-ciboulette.webp', alt: 'Bagels au sésame garnis de fromage frais et de saumon fumé' },
  { src: DOSSIER + 'bagel-saumon-coupe.webp', alt: 'Bagel coupé en deux : fromage frais et saumon fumé' },
];

const EXTRAIT = 'Un petit pain bagel moelleux, du fromage frais et du saumon fumé : la bouchée qui plaît à tous, à l’apéritif comme au brunch.';
const SOUS_PHOTO = [
  'Nos mini bagels au saumon se dégustent en deux ou trois bouchées. Parfaits pour un cocktail, un brunch, une pause gourmande ou un buffet d’entreprise.',
  '',
  '**COMPOSITION**',
  '- Mini pain bagel aux graines.',
  '- Fromage frais.',
  '- Saumon fumé.',
  '',
  '**INFOS CLÉS**',
  '- **Tarif** : 0,90 € TTC la pièce.',
  `- **Minimum** : ${MIN} pièces.`,
  '- **Personnel et livraison** : en supplément.',
];

const fiche = now => ({
  id: SLUG, slug: SLUG, rubrique: 'cocktails-buffets', autresRubriques: [],
  titre: NOM, prixCents: PRIX, coutCents: ACHAT, prixTexte: null, unite: 'pièce', min: MIN, minimumTexte: `Minimum ${MIN} pièces`,
  extrait: EXTRAIT, description: [EXTRAIT],
  seoTitre: 'Mini bagels au saumon fumé | Magnolia Traiteur',
  seoDescription: `Mini bagels au saumon fumé et fromage frais pour cocktails, brunchs et buffets : 0,90 € TTC la pièce, dès ${MIN} pièces.`,
  sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
  photos: PHOTOS.map(p => ({ ...p })), video: null,
  groupes: [], variantes: [], sections: [], details: [],
  regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
  statut: 'visible', maison: true, tva: 10, regime: '', aCompleter: false,
  allergenes: ['Gluten', 'Poissons', 'Lait', 'Sésame'], allergenesAuto: false,
  creeLe: now, createdAt: now, updatedAt: now,
});

async function creerMiniBagelsSaumon(store) {
  if (await store.get('_migr/miniBagelsSaumon1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  const cree = !avant || avant.prixCents == null;
  if (cree) await store.set('produits/' + SLUG, fiche(now));
  await store.set('_migr/miniBagelsSaumon1', { at: now, cree });
  return cree;
}

module.exports = { SLUG, NOM, PRIX, ACHAT, MIN, fiche, creerMiniBagelsSaumon };
