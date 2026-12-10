/* Mini bar à bonbons sur présentoir (Jean-Luc, 2026-12-10) : la fiche « Sur devis » devient un vrai produit.
   Un PETIT chariot (pas un grand), description complète, 4 vraies photos de bar à bonbons (banques libres, sources
   ci-dessous), prix fixé par Jean-Luc et prix d'achat (coutCents, stocké TTC comme au back-office). Une seule fois ;
   ensuite tout se retouche au back-office.
   Sources des photos (licences libres, aucune image générée, aucun texte ni logo) :
   - bonbonnieres-caisse-bois.webp : Unsplash photo-1651940058858-1aa9bcc9dcc8
   - bar-bonbons-pinces.webp : Pexels 17594022
   - bocaux-colores.webp : Unsplash photo-1681508797861-1ffb359bbfa5
   - bonbonnieres-pastel.webp : Pexels 4947149 */
const SLUG = 'mini-bar-a-bonbons-sur-presentoir';
const D = '/site/c/mini-bar-bonbons/';

const PHOTOS = [
  { src: D + 'bonbonnieres-caisse-bois.webp', alt: 'Petit bar à bonbons : bonbonnières vintage de réglisses et guimauves sur une caisse en bois' },
  { src: D + 'bar-bonbons-pinces.webp', alt: 'Bar à bonbons nappé de blanc : bonbonnières en verre, pinces et pelles pour se servir' },
  { src: D + 'bocaux-colores.webp', alt: 'Bocaux de bonbons colorés : bâtonnets acidulés, dragées, bonbons gélifiés et pots à remplir' },
  { src: D + 'bonbonnieres-pastel.webp', alt: 'Bonbonnières en verre remplies de guimauves pastel roses et blanches' },
];

const EXTRAIT = 'Un petit chariot à bonbons livré, installé et repris par notre équipe : bonbonnières vintage éclairées, 2 kg de bonbons, pinces et petits pots. Vos invités se servent librement.';

const SOUS_PHOTO = [
  'Le coin gourmand qui fait sourire petits et grands : un **petit chariot à bonbons**, compact et plein de charme, qui se glisse facilement dans un coin de la salle. Idéal pour un mariage, un baptême, un anniversaire, une communion ou une soirée d’entreprise.', '',
  '**Ce que nous installons pour vous :**',
  '- **Un petit chariot présentoir** nappé, format compact (environ 110 × 60 cm)',
  '- **4 bonbonnières en verre** aspect vintage, mises en valeur par **10 petites LED**',
  '- **2 kg de bonbons** en assortiment : fraises Tagada, bananes, réglisses, langues de chat, Dragibus, crocodiles, colliers de perles et Chupa Chups',
  '- **30 petits pots** pour se servir et **2 pinces**',
  '- **1 présentoir à sucettes** et **2 supports en plexiglas** pour les coupelles',
  '- Un petit panneau « Bar à bonbons »', '',
  'Comptez environ **100 g de bonbons par invité** : le mini bar convient à **une vingtaine de personnes**. Pour plus d’invités, ajoutez un deuxième mini bar ou choisissez notre candy bar.', '',
  'Nous livrons, montons et reprenons le chariot : vous n’avez rien à faire.',
];

const SECTIONS = [{
  titre: 'Ce qui est compris', note: null, apres: null, paragraphes: [],
  items: [
    'Petit chariot présentoir nappé (environ 110 × 60 cm)',
    '4 bonbonnières en verre aspect vintage',
    '10 LED',
    '2 kg de bonbons en assortiment',
    '30 petits pots et 2 pinces',
    '1 présentoir à sucettes',
    '2 supports en plexiglas pour les coupelles',
    '1 panneau « Bar à bonbons »',
    'Mise en place et reprise par notre équipe',
  ],
}];

const DETAILS = [
  'Mise en place et reprise du chariot par notre équipe.',
  'Caution par empreinte de carte bancaire (Visa ou Mastercard, hors Electron, Maestro et Amex), non débitée et bloquée le temps de la location, prise par téléphone avant une livraison ; chèques refusés. En cas de casse, seul le coût de réparation ou de remplacement de la pièce est retenu ; perte ou vol : remplacement à neuf. Location réglée avant la livraison. Prix hors frais de livraison.',
];

async function initMiniBarBonbons(store) {
  if (await store.get('_migr/miniBarBonbons1')) return;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    await store.set('produits/' + SLUG, { ...p, titre: 'Mini bar à bonbons sur présentoir',
      prixCents: 18000, prixTexte: '180,00 € TTC', prixAffiche: null, unite: 'location', min: 1,
      minimumTexte: 'Pour une vingtaine d’invités', coutCents: 10800,
      extrait: EXTRAIT, description: [EXTRAIT], sousPhoto: SOUS_PHOTO, sousPhotoAuto: false,
      sections: SECTIONS, details: DETAILS, photos: PHOTOS,
      allergenes: ['Gluten'], allergenesAuto: false, sansAllergene: false, aCompleter: false,
      seoTitre: undefined, seoDescription: undefined, seoAuto: undefined, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/miniBarBonbons1', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-10, 14 h 49-50) : le mini bar passe à 90 € TTC la location, prix d'achat 60 € TTC, avec 2 kg de bonbons
   (au lieu de 3 kg) : textes remis à jour, une vingtaine d'invités. Une seule fois. */
async function initMiniBarBonbons90(store) {
  if (await store.get('_migr/miniBarBonbons90')) return;
  const p = await store.get('produits/' + SLUG);
  if (p) await store.set('produits/' + SLUG, { ...p, prixCents: 9000, prixTexte: '90,00 € TTC', prixAffiche: null, coutCents: 6000,
    minimumTexte: 'Pour une vingtaine d’invités', extrait: EXTRAIT, description: [EXTRAIT], sousPhoto: SOUS_PHOTO, sousPhotoAuto: false, sections: SECTIONS,
    seoTitre: undefined, seoDescription: undefined, seoAuto: undefined, updatedAt: new Date().toISOString() });
  await store.set('_migr/miniBarBonbons90', { at: new Date().toISOString() });
}

module.exports = { initMiniBarBonbons, initMiniBarBonbons90, SLUG, PHOTOS };
