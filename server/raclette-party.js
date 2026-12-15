'use strict';
/* Raclette party (Jean-Luc, 2026-12-15) : « Dans animation salée, crée-moi animation raclette ou raclette party au prix de 30 € par
   personne. On va dire 29,90 € par personne TTC. Prix d'achat 17,90 €. » puis « bien intégré, qu'on livre tout le matériel, l'appareil
   à raclette, les plats ». (Une cliente venait de demander un appareil à raclette.)
   - Rubrique Animations salées, 29,90 € TTC par personne, dès 10 personnes (comme le barbecue, les burgers, le bar à burrata…).
   - Formule livrée : fromage, pommes de terre, charcuterie, garnitures, appareils à raclette, plats de service ; on reprend tout après.
     Pas d'animateur compris : il est proposé en option, NON coché (les invités font leur raclette eux-mêmes).
   - Prix d'achat (coutCents, 🔒 jamais montré au client) = 17,90 € par personne donné par Jean-Luc, lu TTC comme tous les prix
     d'achat stockés (règle « achat stocké TTC », PR #214).
   - Photos : vraies photos Unsplash (licence Unsplash, usage commercial gratuit), sans texte ni logo ; sources dans data/credits-photos.md.
   - Allergène : Lait (fromage). Charcuterie : nitrites/sulfites selon les produits → phrase « contactez-nous » habituelle du site.
   Créée une fois (_migr/racletteParty1) ; une fiche du même nom avec un prix n'est jamais réécrite. Ensuite tout se retouche
   au back-office. */

const SLUG = 'raclette-party';
const NOM = 'Raclette party';
const R = 'animations-salees';
const PRIX = 2990;         /* 29,90 € TTC par personne */
const MIN = 10;
const ACHAT = 1790;        /* 17,90 € par personne (Jean-Luc), stocké TTC */
const ANIMATEUR = 'animateur-trice-animations-sucrees-et-salees';

const UN = id => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1600&q=80`;
const PHOTOS = [
  { src: UN('photo-1635924210828-ccbe493b6e1d'), alt: 'Fromage à raclette fondu raclé sur des pommes de terre' },
  { src: UN('photo-1582883044880-974679bc1f0d'), alt: 'Demi-meule de raclette qui fond, raclée dans l’assiette' },
  { src: UN('photo-1760445530213-bd887eec98fa'), alt: 'Pommes de terre nappées de fromage fondu, servies dans un plat' },
  { src: UN('photo-1764236307312-6ead0505ad3a'), alt: 'Invités réunis autour d’une table de fromages, charcuterie et bougies' },
];

const EXTRAIT = 'La raclette livrée chez vous, prête à partager : fromage à raclette, pommes de terre, charcuterie, garnitures, appareils à raclette et plats de service. Vos invités font fondre et se régalent, nous reprenons tout le matériel après la fête.';

const SOUS_PHOTO = [
  '**LA RACLETTE PARTY**',
  'Le grand classique des soirées d’hiver, en version traiteur : nous livrons **tout le nécessaire** pour une raclette conviviale, du fromage aux appareils. Vos invités font fondre leur fromage à leur rythme, nappent leurs pommes de terre et piochent dans la charcuterie. Une animation chaleureuse et sans souci pour un anniversaire, une soirée d’entreprise, un séminaire à la montagne ou un repas de fin d’année.', '',
  '**CE QUI EST COMPRIS**',
  '- **Le fromage à raclette**, environ **200 g par invité**',
  '- **Les pommes de terre** cuites, servies chaudes',
  '- **La charcuterie** : jambon cru, jambon blanc, rosette et viande des Grisons ou coppa',
  '- **Les garnitures** : cornichons, petits oignons et salade verte',
  '- **Les appareils à raclette** avec leurs poêlons et spatules, prêts à brancher',
  '- **Les plats de service** pour présenter le fromage, la charcuterie et les garnitures',
  '- **La reprise du matériel** après l’événement', '',
  '**COMMENT ÇA SE PASSE**',
  'Nous livrons le jour J, installons les appareils et dressons les plats. Il suffit de brancher et de régaler vos invités. Si vous le souhaitez, un **animateur ou une animatrice** peut s’occuper de la raclette et servir vos convives (en option).', '',
  '**INFOS CLÉS**',
  `- **Tarif** : 29,90 € TTC par personne, à partir de ${MIN} personnes.`,
  '- **Prévoir** : des prises électriques près des tables.',
  '- **Livraison** : en supplément selon la distance.',
];

const SECTIONS = [{
  titre: 'Ce qui est compris', note: null, apres: null, paragraphes: [],
  items: [
    'Fromage à raclette, environ 200 g par invité',
    'Pommes de terre cuites, servies chaudes',
    'Charcuterie : jambon cru, jambon blanc, rosette, viande des Grisons ou coppa',
    'Cornichons, petits oignons et salade verte',
    'Appareils à raclette avec poêlons et spatules',
    'Plats de service',
    'Reprise du matériel après l’événement',
  ],
}];

const DETAILS = ['Prix hors frais de livraison. Animateur ou animatrice en option.'];

function fiche(now) {
  return {
    id: SLUG, slug: SLUG, rubrique: R, autresRubriques: [],
    titre: NOM, prixCents: PRIX, coutCents: ACHAT, prixTexte: null, prixAffiche: null, unite: 'personne', min: MIN,
    minimumTexte: `Minimum : ${MIN} personnes`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Raclette party livrée à domicile | Magnolia Traiteur',
    seoDescription: 'Raclette livrée avec fromage, pommes de terre, charcuterie, appareils à raclette et plats de service. 29,90 € TTC par personne, dès 10 personnes.',
    sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [], variantes: [], sections: SECTIONS.map(s => ({ ...s, items: s.items.slice() })), details: DETAILS.slice(),
    propositions: [{ titre: 'En option : un animateur ou une animatrice pour servir la raclette', slugs: [ANIMATEUR], coche: false }],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
    statut: 'visible', maison: true, tva: 10, regime: '', aCompleter: false,
    allergenes: ['Lait'], allergenesAuto: false,
    creeLe: now, createdAt: now, updatedAt: now,
  };
}

async function creerRaclette(store) {
  if (await store.get('_migr/racletteParty1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (!avant || avant.prixCents == null) {
    const f = fiche(now);
    if (avant) Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now, ordres: avant.ordres });
    if (!(await store.get('produits/' + ANIMATEUR))) f.propositions = [];
    await store.set('produits/' + SLUG, f);
    cree = true;
  }
  await store.set('_migr/racletteParty1', { at: now, cree });
  return true;
}

module.exports = { SLUG, NOM, PRIX, MIN, ACHAT, PHOTOS, fiche, creerRaclette };
