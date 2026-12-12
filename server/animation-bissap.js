'use strict';
/* Animation bissap (Jean-Luc, 2026-12-12) : « crée-moi dans les animations une animation BISAP… une boisson africaine. Tu me fais une
   définition, tu me trouves une photo et tu mets un prix du marché. Une animation qui durera 2 heures. »
   - Rubrique Animations sucrées & desserts, section « Nos animations » (comme le sorbet coco ou la barbe à papa).
   - Prix au nombre d'invités comme les autres animations : 8,90 € TTC par personne, dès 30 personnes, hôtesse comprise (2 h).
     Repères du marché relevés le 2026-12-12 (Île-de-France) : bar à jus / cocktails sans alcool en événement 9 à 12 € par
     invité (Jungle Juice, Val-d'Oise, Mariages.net) ; stand de jus et smoothies avec animateur 1 320 € HT pour 60 personnes
     et 3 h, soit ~22 € HT par invité (Funbooker) ; bar à cocktails 1 500 € les 4 h (Actif Drinks, Paris). Le bissap fait
     maison coûte moins cher qu'un smoothie à la machine : on se place juste sous le bas de la fourchette.
   - Prix d'achat (coutCents, TTC, 🔒 jamais montré au client) = ESTIMATION par invité : 0,40 L de bissap avec fleurs d'hibiscus,
     sucre, menthe, gingembre, ananas (~1 €), gobelets et pailles (~0,20 €), hôtesse 3 h sur place pour 30-40 invités (~2,30 €).
   - Photos : vraies photos Pexels (licence Pexels, libres), sans texte ni logo :
     13976313 (verres ciselés et fleurs séchées), 37179938 (bissap à la menthe), 37228408 (verre glacé et fleurs séchées),
     36630822 (grand verre au citron vert). Sources aussi dans data/credits-photos.md.
   - Aucun des 14 allergènes dans la recette (hibiscus, eau, sucre, menthe, gingembre, ananas).
   Créée une fois (_migr/animationBissap1) ; une fiche du même nom avec un prix n'est jamais réécrite. Ensuite tout se retouche
   au back-office. */

const { ordreDans } = require('./catalogue');

const SLUG = 'animation-bissap';
const NOM = 'Animation bissap (2 h)';
const R = 'douceurs';
const PRIX = 890;          /* 8,90 € TTC par personne */
const MIN = 30;
const ACHAT = 350;         /* estimation TTC par personne */

const PX = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1600`;
const PHOTOS = [
  { src: PX(13976313), alt: 'Verres ciselés de bissap rouge rubis et fleurs d’hibiscus séchées' },
  { src: PX(37179938), alt: 'Grand verre de bissap glacé à la menthe fraîche' },
  { src: PX(37228408), alt: 'Bissap frais servi avec des glaçons et des fleurs d’hibiscus séchées' },
  { src: PX(36630822), alt: 'Bissap servi en grand verre avec une rondelle de citron vert' },
];

const EXTRAIT = 'Un stand de bissap frais pendant 2 heures : la boisson rouge rubis à la fleur d’hibiscus, servie bien fraîche par notre hôtesse, nature ou parfumée à la menthe, au gingembre ou à l’ananas.';

const SOUS_PHOTO = [
  '**QU’EST-CE QUE LE BISSAP ?**',
  'Le bissap est la boisson emblématique de l’Afrique de l’Ouest, du Sénégal au Mali en passant par la Côte d’Ivoire. On l’obtient en faisant infuser des **fleurs d’hibiscus séchées** dans de l’eau, puis en le sucrant et en le servant **très frais**. Sa couleur rouge rubis et son goût fruité, légèrement acidulé, entre la groseille et la framboise, en font une boisson sans alcool très désaltérante, que l’on parfume souvent à la menthe, au gingembre ou à l’ananas.', '',
  '**L’ANIMATION**',
  'Pendant **2 heures**, notre hôtesse tient un joli stand de bissap fait maison : elle sert vos invités au verre, avec des glaçons, et leur fait goûter les différentes saveurs. Une animation colorée et rafraîchissante, parfaite pour un mariage, un baptême, un anniversaire, une soirée africaine ou un cocktail d’entreprise.', '',
  '**CE QUI EST COMPRIS**',
  '- **Le bissap fait maison**, environ **40 cl par invité**',
  '- **3 saveurs** au choix : nature, menthe, gingembre ou ananas',
  '- **Le stand** nappé avec ses fontaines à boisson, les glaçons et la décoration (fleurs d’hibiscus, fruits frais)',
  '- **Les gobelets** éco-responsables et les pailles',
  '- **Une hôtesse** pendant 2 heures, mise en place et rangement compris', '',
  '**INFOS CLÉS**',
  `- **Tarif** : 8,90 € TTC par personne, à partir de ${MIN} personnes.`,
  '- **Durée** : 2 heures de service.',
  '- **Livraison** : en supplément selon la distance.',
];

const SECTIONS = [{
  titre: 'Ce qui est compris', note: null, apres: null, paragraphes: [],
  items: [
    'Bissap fait maison, environ 40 cl par invité',
    '3 saveurs au choix : nature, menthe, gingembre ou ananas',
    'Stand nappé, fontaines à boisson, glaçons et décoration',
    'Gobelets éco-responsables et pailles',
    '1 hôtesse pendant 2 heures',
    'Mise en place et rangement',
  ],
}];

const DETAILS = ['Durée : 2 heures de service. Prix hors frais de livraison.'];

function fiche(now) {
  return {
    id: SLUG, slug: SLUG, rubrique: R, autresRubriques: [], rangement: 'animations', rangements: { [R]: 'animations' },
    titre: NOM, prixCents: PRIX, coutCents: ACHAT, prixTexte: null, prixAffiche: null, unite: 'personne', min: MIN,
    minimumTexte: `Minimum : ${MIN} personnes`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Animation bissap pour vos événements | Magnolia Traiteur',
    seoDescription: 'Stand de bissap frais à la fleur d’hibiscus pendant 2 h, nature, menthe, gingembre ou ananas, servi par notre hôtesse. 8,90 € TTC par personne.',
    sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [], variantes: [], sections: SECTIONS.map(s => ({ ...s, items: s.items.slice() })), details: DETAILS.slice(),
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
    statut: 'visible', maison: true, tva: 10, regime: '', aCompleter: false,
    allergenes: [], allergenesAuto: false, sansAllergene: true,
    creeLe: now, createdAt: now, updatedAt: now,
  };
}

async function creerAnimationBissap(store) {
  if (await store.get('_migr/animationBissap1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (!avant || avant.prixCents == null) {
    const f = fiche(now);
    /* rangé juste après l'animation sorbet coco, sinon en fin des animations */
    const sorbet = await store.get('produits/animation-sorbet-coco-a-l-antillaise');
    if (sorbet) f.ordres = { [R]: ordreDans(sorbet, R) + 0.5 };
    if (avant) Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now, ordres: { ...(avant.ordres || {}), ...(f.ordres || {}) } });
    await store.set('produits/' + SLUG, f);
    cree = true;
  }
  await store.set('_migr/animationBissap1', { at: now, cree });
  return true;
}

module.exports = { SLUG, NOM, PRIX, MIN, ACHAT, PHOTOS, fiche, creerAnimationBissap };
