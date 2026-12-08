'use strict';
/* Paëlla végétarienne (Jean-Luc, 2026-12-08) : « rajoute dans la paella une paella qui s'appellera la paella végétarienne,
   avec les ingrédients de la fiche (poivrons, oignons, champignons, citron, petits pois ; 100 % sans viande).
   Prix de vente 11,90 €, prix d'achat 4 €. »
   - Rangée avec les autres paëllas (Saveurs du monde › Paëlla party, section « Nos paëllas »), juste après elles.
   - Minimum, unité, règles (pack, personnel) et bloc « Livraison et service » repris de la Paëlla royale, pour suivre
     la même règle que les autres paëllas (la quantité de départ d'une fiche est toujours son minimum).
   - Prix d'achat : 4 € compris HT, comme le champ « Prix d'achat HT » du back-office (stocké TTC, TVA 10 % → 4,40 €).
   - Allergènes posés à la main (le mot « paella » ferait cocher crustacés et mollusques) : céleri (bouillon de légumes).
   - Aussi rangée dans « Produits végétariens et véganes ».
   - Photos : Wikimedia Commons, licence CC BY-SA 4.0 (voir data/credits-photos.md), crédit affiché sous la galerie.
   Créée une fois (_migr/paellaVegetarienne1) ; ensuite tout se change au back-office. */

const SLUG = 'paella-vegetarienne';
const VEG = 'traiteur-vegetarien-vegan';
const PRIX = 1190;
const ACHAT_HT = 400;
const CREDIT = 'Photos de paëlla aux légumes : Wikimedia Commons (Avicentegil, CC BY-SA 4.0 ; Francesc Fort, CC BY-SA 4.0).';
const PHOTOS = [
  { src: '/site/c/paella-vegetarienne/paella-legumes-1.webp', alt: 'Grande paëlla aux légumes : poivrons rouges, courgettes, aubergines et petits pois' },
  { src: '/site/c/paella-vegetarienne/paella-legumes-2.webp', alt: 'Paëlla végétarienne aux champignons, poivrons et légumes verts' },
];
const EXTRAIT = 'Colorée et gourmande, 100 % sans viande ni poisson : riz au safran, poivrons, oignons, champignons et petits pois, avec des quartiers de citron.';
const COMPOSITION = { note: null, apres: null, titre: 'Composition de la paëlla végétarienne', paragraphes: [],
  items: ['Riz au safran.', 'Poivrons.', 'Oignons.', 'Champignons.', 'Petits pois.', 'Citron.', '100 % sans viande ni poisson.'] };

const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

async function creerPaellaVegetarienne(store) {
  if (await store.get('_migr/paellaVegetarienne1')) return false;
  const now = new Date().toISOString();
  if (!(await store.get('produits/' + SLUG))) {
    const royale = (await store.get('produits/paella-royale')) || {};
    const mer = (await store.get('produits/paella-de-la-mer')) || {};
    const min = royale.min || mer.min || 6;
    const unite = royale.unite || 'personne';
    const titre = /paëlla/i.test(royale.titre || '') ? 'Paëlla végétarienne' : 'Paella végétarienne';
    const autres = (royale.sections || []).filter(s => !/^Composition/i.test(s.titre || ''));
    const ordres = [royale.ordre, mer.ordre].filter(x => typeof x === 'number');
    await store.set('produits/' + SLUG, {
      id: SLUG, slug: SLUG, rubrique: 'saveurs-du-monde', autresRubriques: [VEG], sous: 'paella-party', autresSous: [],
      rangement: royale.rangement || 'buffets', rangements: { [VEG]: 'veg-formules' },
      titre, prixCents: PRIX, coutCents: Math.round(ACHAT_HT * 1.1), prixTexte: null, unite, min,
      minimumTexte: royale.minimumTexte || `Minimum : ${min} personnes`,
      extrait: EXTRAIT, description: [EXTRAIT],
      sousPhoto: [
        EXTRAIT, '',
        '**CE QUI EST COMPRIS**',
        '- **Garniture** : poivrons, oignons, champignons et petits pois, sur un riz parfumé au safran.',
        '- **Pour servir** : quartiers de citron.',
        '', '**INFOS CLÉS**',
        `- **Tarif** : ${eur(PRIX)} TTC par personne, ${min} personnes minimum.`,
        '- **100 % sans viande ni poisson** : idéale pour vos invités végétariens.',
      ], sousPhotoAuto: false,
      seoTitre: 'Paëlla végétarienne livrée | Magnolia Traiteur',
      seoDescription: `Paëlla végétarienne livrée prête à servir : poivrons, oignons, champignons, petits pois et citron, 100 % sans viande. ${eur(PRIX)} TTC/pers., dès ${min} personnes.`,
      photos: PHOTOS.map(p => ({ ...p })), creditPhotos: CREDIT, video: null,
      groupes: [], variantes: [], details: [],
      sections: [COMPOSITION, ...autres.map(s => ({ ...s, items: [...(s.items || [])] }))],
      regles: royale.regles || { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
      ordre: ordres.length ? Math.max(...ordres) + 0.1 : 200, statut: 'visible', maison: true, tva: 10,
      allergenes: ['Céleri'], allergenesAuto: false, regime: 'vegetarien', aCompleter: false,
      creeLe: now, createdAt: now, updatedAt: now,
    });
  }
  await store.set('_migr/paellaVegetarienne1', { at: now });
  return true;
}

module.exports = { SLUG, PRIX, ACHAT_HT, creerPaellaVegetarienne };
