'use strict';
/* Champagne André Diligent : bouteille de 75 cl, magnum de 1,5 L et jéroboam de 3 L sur la même fiche (Jean-Luc, 2026-12-27).
   Le magnum et le jéroboam ont leur propre prestation (prix, prix d'achat, stock, devis), mais pas leur propre page : le champ
   `formatDe` les rattache à la fiche de la bouteille, qui montre un compteur par format (champ `formats`, server/views.js + public/js/site.js).
   Prix d'achat donnés par Jean-Luc TTC et enregistrés TTC ; le back-office les affiche HT : 14,08 €, 31,67 € et 124,17 €.
   Texte : faits de la page « notre histoire » et de la fiche Véhémence du producteur (champagne-andre-diligent.com), avec nos mots.
   Une seule fois (_migr/champagneFormats1) ; ensuite tout se change au back-office. */
const SLUG = 'champagne-andre-diligent';
const MAGNUM = 'magnum-champagne-andre-diligent', JEROBOAM = 'jeroboam-champagne-andre-diligent';
const ACHAT_75 = 1690;
const OPTION_PLATEAUX = 'bouteille-champagne-andre-diligent';
/* photos détourées du producteur envoyées par Jean-Luc ; la même sert au magnum et au jéroboam. Le mot « magnum » dans un texte de photo
   compte : l'offre « magnum offert » des relances prend la première photo de la fiche qui le contient (photoMagnum, server/index.js) */
const D = '/site/c/cave/', GRAND_FORMAT = D + 'andre-diligent-grand-format.webp';
const PHOTOS = [
  { src: D + 'andre-diligent-trois-formats.webp', alt: 'Champagne André Diligent, cuvée Véhémence, en 75 cl, 1,5 L et 3 L' },
  { src: D + 'andre-diligent-etiquette.webp', alt: 'Étiquette et bouchon du champagne André Diligent, cuvée Véhémence' },
  { src: D + 'andre-diligent-75-cl.webp', alt: 'Bouteille de champagne André Diligent, cuvée Véhémence, 75 cl' },
  { src: GRAND_FORMAT, alt: 'Magnum de champagne André Diligent, cuvée Véhémence' },
];
const GRANDS = [
  { slug: MAGNUM, unite: 'magnum', contenance: '1,5 L', titre: 'Magnum de champagne André Diligent (1,5 L)', prixCents: 5900, coutCents: 3800, ordre: 1, photo: { src: GRAND_FORMAT, alt: 'Magnum de champagne André Diligent, cuvée Véhémence' },
    extrait: 'Notre champagne de récoltant en magnum de 1,5 L, l’équivalent de deux bouteilles.' },
  { slug: JEROBOAM, unite: 'jéroboam', contenance: '3 L', titre: 'Jéroboam de champagne André Diligent (3 L)', prixCents: 19990, coutCents: 14900, ordre: 2, photo: { src: GRAND_FORMAT, alt: 'Jéroboam de champagne André Diligent, cuvée Véhémence' },
    extrait: 'Notre champagne de récoltant en jéroboam de 3 L, l’équivalent de quatre bouteilles : la pièce maîtresse de votre réception.' },
];
const SOUS_PHOTO = [
  '**UNE HISTOIRE DE FAMILLE, À BUXEUIL**',
  'Au XVIIe siècle déjà, des Diligent travaillaient la vigne à Buxeuil, un village de l’Aube. Trois siècles plus tard, au lendemain de la Seconde Guerre mondiale, André Diligent et son père Georges posent pour la première fois leur nom sur leurs cuvées. Aujourd’hui, Joël et Patrick poursuivent l’aventure, avec l’envie de transmettre leur savoir à leurs fils, Thomas et Aurélien.',
  '',
  '**DANS LE VERRE : LA CUVÉE VÉHÉMENCE**',
  'Un brut généreux et élégant, signature de la maison depuis 1950. Des notes de fruits secs, la fraîcheur des agrumes, et un assemblage de cépages qui lui donne son équilibre. Il ouvre l’apéritif, accompagne vos pièces cocktail et fait pétiller les toasts.',
  '',
  '**TROIS FORMATS POUR VOTRE RÉCEPTION**',
  '- **La bouteille (75 cl)** : environ 6 flûtes, pour servir à table ou compléter un buffet.',
  '- **Le magnum (1,5 L)** : environ 12 flûtes, le format convivial des belles tablées.',
  '- **Le jéroboam (3 L)** : environ 24 flûtes, celui qu’on apporte au moment du gâteau et que tout le monde photographie.',
  '',
  '**FICHE TECHNIQUE**',
  '- **Dosage** : brut',
  '- **Teneur en alcool** : 12 % vol.',
  '- **Poids** : 1,7 kg la bouteille de 75 cl, 6,8 kg le jéroboam',
  '- **Élaboré par** : SCEV La Vignobloise, récoltant-manipulant à Buxeuil',
  '- Produit de France. Contient des sulfites.',
  '',
  'L’abus d’alcool est dangereux pour la santé, à consommer avec modération.',
];

/* formats en vente d'une fiche : [{ slug, titre, photo, prixCents, unite, contenance, info }], vide s'il n'y en a pas au moins deux */
function formatsDe(c, p) {
  const L = (p?.formats || []).map(f => ({ f, x: f.slug === p.slug ? p : c.bySlug.get(f.slug) }))
    .filter(({ x }) => x && x.statut !== 'masque' && x.prixCents != null)
    .map(({ f, x }) => ({ slug: x.slug, titre: x.titre, photo: x.photos?.[0]?.src || p.photos?.[0]?.src || '', prixCents: x.prixCents, unite: x.unite || '', article: f.article || 'la', contenance: x.contenuPortion || '', info: f.info || '' }));
  return L.length > 1 ? L : [];
}

async function initChampagneFormats(store) {
  if (await store.get('_migr/champagneFormats1')) return false;
  const at = new Date().toISOString();
  const p = await store.get('produits/' + SLUG);
  if (!p) return false;
  const ancienAchat = p.coutCents;
  const fin = 'Bouteille de 75 cl, magnum de 1,5 L ou jéroboam de 3 L, livrés à température ambiante avec votre commande.';
  await store.set('produits/' + SLUG, { ...p, coutCents: ACHAT_75, contenuPortion: '75 cl',
    description: (p.description || []).map(t => /^Bouteille de 75 cl, livrée/.test(t) ? fin : t), sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: [...(p.photos || []), ...PHOTOS.map(x => ({ ...x }))],
    formats: [{ slug: SLUG, article: 'la', info: '≈ 6 flûtes' }, { slug: MAGNUM, article: 'le', info: '≈ 12 flûtes' }, { slug: JEROBOAM, article: 'le', info: '≈ 24 flûtes' }], updatedAt: at });
  for (const g of GRANDS) {
    if (await store.get('produits/' + g.slug)) continue;
    await store.set('produits/' + g.slug, { id: g.slug, slug: g.slug, formatDe: SLUG, rubrique: p.rubrique, autresRubriques: [], sous: '', autresSous: [], rangement: p.rangement || 'champagne',
      titre: g.titre, prixCents: g.prixCents, coutCents: g.coutCents, prixTexte: null, unite: g.unite, contenuPortion: g.contenance, min: 1, minimumTexte: null, tva: 20,
      extrait: g.extrait, description: [g.extrait, 'Livré à température ambiante avec votre commande.'], sousPhoto: [g.extrait], sousPhotoAuto: false, sections: [], details: [],
      photos: [{ ...g.photo }], video: null, groupes: [], variantes: [], regles: { ...(p.regles || {}) }, ordre: g.ordre, statut: 'visible', maison: true,
      fournisseurs: (p.fournisseurs || []).slice(), allergenes: (p.allergenes || []).slice(), aCompleter: false,
      seoTitre: g.titre + ' | Magnolia', seoDescription: `${g.titre}, livré avec votre commande en Île-de-France par Magnolia Traiteur.`, createdAt: at, updatedAt: at });
  }
  /* même bouteille vendue avec les plateaux repas : même nouveau prix d'achat, seulement si elle suivait l'ancien */
  let plateaux = 0;
  if (ancienAchat != null) for (const { id, data: x } of await store.list('produits')) {
    let change = false;
    const groupes = (x?.groupes || []).map(g => ({ ...g, options: (g.options || []).map(o => o.id === OPTION_PLATEAUX && o.coutCents === ancienAchat ? (change = true, { ...o, coutCents: ACHAT_75 }) : o) }));
    if (change) { await store.set('produits/' + id, { ...x, groupes }); plateaux++; }
  }
  await store.set('_migr/champagneFormats1', { at, ancienAchat: ancienAchat ?? null, plateaux });
  return true;
}

/* Jean-Luc (2026-12-27) : plus de texte entre le paiement en plusieurs fois et la quantité, celui sous la photo présente déjà le champagne.
   Une seule fois ; l'ancien texte est gardé dans _migr/champagneSansTexte. Rien ne remplit ce champ tout seul (l'IA n'y écrit que sur clic). */
async function retirerTexteSousPrix(store) {
  if (await store.get('_migr/champagneSansTexte')) return false;
  const p = await store.get('produits/' + SLUG);
  if (!p) return false;
  const at = new Date().toISOString();
  await store.set('produits/' + SLUG, { ...p, description: [], updatedAt: at });
  await store.set('_migr/champagneSansTexte', { at, ancien: p.description || [] });
  return true;
}

module.exports = { SLUG, MAGNUM, JEROBOAM, formatsDe, initChampagneFormats, retirerTexteSousPrix };
