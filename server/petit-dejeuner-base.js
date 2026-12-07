'use strict';
/* Accueil café ou petit-déjeuner de base (Jean-Luc, 2026-12-07) : « je veux vraiment qu'on ait un prix sur ce produit, pas de devis ».
   - Prix fixé d'après le marché des traiteurs d'Île-de-France (formules viennoiseries + jus + café de 8 à 12 € HT/pers.
     hors livraison), un peu au-dessus : 10,90 € TTC par personne.
   - Minimum 10 personnes ; la quantité de départ d'une fiche = le minimum (règle du site).
   - Description sous le prix : ce qui est servi, avec les quantités par personne.
   - Le prix d'achat n'est PAS écrit ici (dépôt public) : Jean-Luc le saisit au back-office.
   Une fois (_migr/petitDejBase1) ; tout reste modifiable ensuite au back-office. */

const SLUG = 'accueil-cafe-ou-petit-dejeuner-de-base';
const PRIX = 1090;
const MIN = 10;

const EXTRAIT = 'Café, thés, jus de fruits, eaux et 2 mini viennoiseries pur beurre par personne : l’accueil du matin simple et généreux, livré et installé.';
const SOUS_PHOTO = [
  'L’essentiel pour accueillir vos invités le matin : une réunion, une formation, un séminaire ou l’arrivée de vos clients. Tout est livré et installé avant leur arrivée, ils n’ont plus qu’à se servir.',
  '',
  '**CE QUI EST SERVI, PAR PERSONNE**',
  '- **2 mini viennoiseries pur beurre** : 1 mini croissant et 1 mini pain au chocolat.',
  '- **Café à volonté** : environ 2 tasses par personne, en thermos inox qui le gardent bien chaud.',
  '- **Thés et infusions** : Earl Grey, thé vert et infusion, avec eau chaude en thermos.',
  '- **Jus d’orange et jus de pomme** : 20 cl par personne.',
  '- **Eaux plate et gazeuse** : 25 cl par personne.',
  '',
  '**LE MATÉRIEL COMPRIS**',
  '- Gobelets, tasses jetables, cuillères, touillettes, serviettes.',
  '- Sucre, édulcorant et lait.',
  '- Corbeilles pour les viennoiseries et mise en place sur votre table.',
  '',
  '**INFOS CLÉS**',
  `- **Tarif** : 10,90 € TTC par personne, ${MIN} personnes minimum.`,
  '- **Livraison** : tôt le matin, 7 jours sur 7, sur Paris et toute l’Île-de-France (frais selon la distance).',
];
const COMPRIS = ['2 mini viennoiseries pur beurre par personne (croissant, pain au chocolat)', 'Café à volonté', 'Thés et infusions', 'Jus d’orange et de pomme (20 cl par personne)', 'Eaux plate et gazeuse', 'Gobelets, tasses, cuillères, serviettes, sucre et lait'];
const SEO_TITRE = 'Petit-déjeuner de base livré · 10,90 €/pers. | Magnolia';
const SEO_DESCRIPTION = 'Café, thés, jus, eaux et 2 mini viennoiseries pur beurre par personne : 10,90 € TTC, dès 10 personnes. Livré et installé 7 j/7 en Île-de-France.';
const DETAILS = ['Viennoiseries livrées en corbeilles ; boissons chaudes en thermos inox ; jus et eaux au frais. Mise en place comprise.'];

async function petitDejBase(store) {
  if (await store.get('_migr/petitDejBase1')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    /* textes Google : réécrits avec le prix, sauf s'ils ont été tapés à la main au back-office */
    const auto = !p.seoTitre || !!p.seoAuto && p.seoTitre === p.seoAuto.titre;
    const seo = auto ? { seoAuto: null, seoTitre: SEO_TITRE, seoDescription: SEO_DESCRIPTION } : {};
    const sections = (p.sections || []).map(s => /compris/i.test(s.titre || '') ? { ...s, items: COMPRIS.slice() } : s);
    if (!sections.some(s => /compris/i.test(s.titre || ''))) sections.push({ titre: 'Ce qui est compris', items: COMPRIS.slice(), paragraphes: [], note: null, apres: null });
    const allergenes = [...new Set(['Gluten', ...(p.allergenes || [])])];
    await store.set('produits/' + SLUG, { ...p, ...seo, prixCents: PRIX, prixTexte: null, prixAffiche: null, unite: 'personne', min: MIN,
      minimumTexte: `Minimum de commande : ${MIN} personnes`, extrait: EXTRAIT, description: [EXTRAIT],
      sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false, sections, details: DETAILS.slice(), allergenes,
      updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/petitDejBase1', { at: new Date().toISOString(), trouve: !!p });
  return true;
}

module.exports = { SLUG, PRIX, MIN, SOUS_PHOTO, petitDejBase };
