'use strict';
/* Bar à sucettes (Jean-Luc, 2026-12-10) : « bar à sucettes de 49 sucettes vendu 130 € TTC avec le support, prix d'achat 50 € ;
   les sucettes, c'est des Chupa Chups multi-parfums ». Rubrique Animations sucrées & desserts, section « En location »
   (juste après le Candy bar), et aussi dans Mobilier et matériel à la location (même section).
   - Depuis le 2026-12-27 (Jean-Luc) : vendu 59 € TTC, prix d'achat 40 € TTC le bar complet (coutCents, stocké TTC, 🔒 jamais
     montré au client). Avant : 130 € TTC, achat 66,80 € TTC. Fiche en ligne reprise une fois (_migr/barSucettesPrix59).
   - Les sucettes seules : boîte de 50 « The Best of » achetée par lot de 2 à 34,29 € TTC (17,145 € TTC la boîte, 0,3429 € la sucette).
   - Les sucettes entrent aussi au stock (Gestion des stocks › Épicerie sèche), avec la photo de la boîte, reliées à la fiche :
     un bar vendu = 0,98 boîte (49 sucettes sur 50). Le nom du magasin n'est écrit nulle part.
   - Photos du site : vraies photos libres, sans marque ni texte (sources dans data/credits-photos.md).
   - Pas d'animateur proposé (bar en libre-service, comme le Candy bar).
   Créé une fois (_migr/barSucettes1) ; une fiche vide du même nom est complétée, une fiche avec un prix n'est jamais réécrite. */

const { ordreDans } = require('./catalogue');

const SLUG = 'bar-a-sucettes';
const NOM = 'Bar à sucettes (49 sucettes Chupa Chups)';
const R = 'douceurs';
const LOC = 'mobilier-a-la-location';
const PRIX = 5900;
const SUCETTES = 49;
const ACHAT_BOITE_50 = 1714.5;       /* TTC : lot de 2 boîtes de 50 à 34,29 € */
const ACHAT = 4000;                  /* TTC, le bar complet */

/* photo envoyée par Jean-Luc le 2026-12-13 (« mets cette photo à la place de celle qui existe ») : remplace la photo Unsplash */
const PHOTO_MUR = '/site/c/douceurs/bar-a-sucettes-mur.webp';
const ANCIENNE_PHOTO = 'https://images.unsplash.com/photo-1532117364815-720cd35ff6e3';

const PHOTOS = [
  { src: PHOTO_MUR, alt: 'Mur à sucettes « Bar à sucettes » garni de sucettes Chupa Chups multi-parfums' },
  { src: 'https://images.pexels.com/photos/19599854/pexels-photo-19599854.jpeg?auto=compress&cs=tinysrgb&w=1600', alt: 'Sucettes rondes multi-parfums dans leur emballage transparent' },
];

const EXTRAIT = `${SUCETTES} sucettes Chupa Chups multi-parfums présentées sur notre support en bois « Bar à sucettes » : une touche gourmande et colorée qui attire tous les regards.`;
const SOUS_PHOTO = [
  'Un mur de sucettes à croquer des yeux avant de les croquer tout court : parfait pour un anniversaire, un mariage, une baby shower ou un salon.',
  '',
  '**CE QUI EST COMPRIS**',
  `- **${SUCETTES} sucettes Chupa Chups** multi-parfums (fraise, cola, orange, pomme, fruits rouges…).`,
  `- **Le support en bois « Bar à sucettes »** de ${SUCETTES} emplacements, posé sur pied.`,
  '',
  '**INFOS CLÉS**',
  '- **Tarif** : 59,00 € TTC le bar complet.',
  '- **Livraison** : en supplément.',
];

function fiche(now) {
  const f = {
    id: SLUG, slug: SLUG, rubrique: R, autresRubriques: [LOC], rangement: 'location', rangements: { [R]: 'location', [LOC]: 'location' },
    titre: NOM, prixCents: PRIX, coutCents: ACHAT, prixTexte: null, unite: 'bar', min: 1, minimumTexte: `Un bar = ${SUCETTES} sucettes et son support`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Bar à sucettes Chupa Chups 49 sucettes | Magnolia Traiteur',
    seoDescription: `Bar à sucettes : ${SUCETTES} sucettes Chupa Chups multi-parfums sur un support en bois. 59 € TTC, livré en Île-de-France.`,
    sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [], variantes: [], sections: [], details: [],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
    statut: 'visible', maison: true, tva: 20, regime: '', aCompleter: false,
    creeLe: now, createdAt: now, updatedAt: now,
  };
  /* parfums « fraise-crème » et « lait » de l'assortiment : lait (TVA 20 % = la détection automatique ne s'applique pas) */
  f.allergenes = ['Lait'];
  f.allergenesAuto = false;
  return f;
}

/* article du stock : la boîte de 50 sucettes (photo de la boîte envoyée par Jean-Luc, usage interne au back-office) */
const ARTICLE_ID = 'sucettes-chupa-chups-the-best-of-boite-de-50';
const article = now => ({
  id: ARTICLE_ID, nom: 'Sucettes Chupa Chups « The Best of » (boîte de 50)', categorie: 'epicerie', unite: 'boîte', fournisseur: '',
  emplacement: '', seuil: 2, location: false, produits: [{ slug: SLUG, facteur: Math.round(SUCETTES / 50 * 100) / 100 }, { slug: SLUG_BOITE, facteur: 1 }],
  prixHt: Math.round(ACHAT_BOITE_50 / 1.2) / 100, /* 14,29 € HT (confiserie, TVA 20 %) */
  photo: '/site/stock/sucettes-chupa-chups-the-best-of.webp',
  remarque: 'Achetées par lot de 2 boîtes (34,29 € TTC le lot). 49 sucettes par bar à sucettes.', origine: 'Bar à sucettes', creeLe: now,
});

/* les sucettes elles-mêmes au catalogue (Jean-Luc, 2026-12-10 : « à rentrer dans les produits avec la photo ») : fiche MASQUÉE
   (jamais sur le site : la photo porte la marque), prix d'achat de la boîte de 50, prix de vente à fixer par Jean-Luc au back-office */
const SLUG_BOITE = 'sucettes-chupa-chups-the-best-of-boite-de-50';
const ficheBoite = now => ({
  id: SLUG_BOITE, slug: SLUG_BOITE, rubrique: R, autresRubriques: [], rangement: 'divers', rangements: { [R]: 'divers' },
  titre: 'Sucettes Chupa Chups « The Best of » (boîte de 50)', prixCents: null, coutCents: Math.round(ACHAT_BOITE_50), prixTexte: null, unite: 'boîte', min: 1, minimumTexte: '',
  extrait: '50 sucettes Chupa Chups multi-parfums en boîte : celles de notre bar à sucettes.', description: ['50 sucettes Chupa Chups multi-parfums en boîte : celles de notre bar à sucettes.'],
  seoTitre: 'Sucettes Chupa Chups The Best of, boîte de 50 | Magnolia', seoDescription: 'Boîte de 50 sucettes Chupa Chups multi-parfums, celles du bar à sucettes Magnolia.',
  sousPhoto: [], sousPhotoAuto: false, photos: [{ src: '/site/stock/sucettes-chupa-chups-the-best-of.webp', alt: 'Boîte de 50 sucettes Chupa Chups The Best of' }], video: null,
  groupes: [], variantes: [], sections: [], details: [],
  regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
  statut: 'masque', maison: false, tva: 20, regime: '', aCompleter: false, allergenes: ['Lait'], allergenesAuto: false, creeLe: now, createdAt: now, updatedAt: now,
});

async function creerBarSucettes(store) {
  if (await store.get('_migr/barSucettes1')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (!avant || avant.prixCents == null) {
    const f = fiche(now);
    const candy = await store.get('produits/candy-bar-a-la-location');
    if (candy) f.ordres = { [R]: ordreDans(candy, R) + 0.5, [LOC]: ordreDans(candy, LOC) + 0.5 };
    if (avant) {
      const deja = new Set(f.photos.map(x => x.src));
      f.photos.push(...(avant.photos || []).filter(x => x?.src && !deja.has(x.src)));
      Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now, ordres: { ...(avant.ordres || {}), ...(f.ordres || {}) } });
    }
    await store.set('produits/' + SLUG, f);
    cree = true;
  }
  if (!(await store.get('produits/' + SLUG_BOITE))) await store.set('produits/' + SLUG_BOITE, ficheBoite(now));
  if (!(await store.get('stockArticles/' + ARTICLE_ID))) await store.set('stockArticles/' + ARTICLE_ID, article(now));
  await store.set('_migr/barSucettes1', { at: now, cree, complete: !!avant });
  return true;
}

/* Remplace UNE fois la photo principale (Unsplash) par celle de Jean-Luc, en tête de galerie ; les autres photos sont gardées */
async function photoBarSucettes2(store) {
  if (await store.get('_migr/barSucettesPhoto2')) return false;
  const p = await store.get('produits/' + SLUG);
  let fait = false;
  if (p) {
    const autres = (p.photos || []).filter(x => { const src = x?.src || x; return src && src !== PHOTO_MUR && !String(src).startsWith(ANCIENNE_PHOTO); });
    await store.set('produits/' + SLUG, { ...p, photos: [{ ...PHOTOS[0] }, ...autres], updatedAt: new Date().toISOString() });
    fait = true;
  }
  await store.set('_migr/barSucettesPhoto2', { at: new Date().toISOString(), fait });
  return fait;
}

/* 59 € TTC, achat 40 € TTC (Jean-Luc, 2026-12-27), UNE fois ; le prix écrit dans les textes de la fiche suit, le reste est gardé */
const textePrix = v => typeof v === 'string' ? v.replace(/\b130(,00)?(?=\s*€)/g, '59$1') : Array.isArray(v) ? v.map(textePrix) : v;
async function prixBarSucettes59(store) {
  if (await store.get('_migr/barSucettesPrix59')) return false;
  const p = await store.get('produits/' + SLUG), at = new Date().toISOString();
  if (p) {
    const q = { ...p, prixCents: PRIX, coutCents: ACHAT, updatedAt: at };
    for (const k of ['extrait', 'description', 'sousPhoto', 'seoTitre', 'seoDescription']) if (p[k] != null) q[k] = textePrix(p[k]);
    await store.set('produits/' + SLUG, q);
  }
  await store.set('_migr/barSucettesPrix59', { at, fait: !!p, avant: p ? { prixCents: p.prixCents, coutCents: p.coutCents } : null });
  return !!p;
}

module.exports = { prixBarSucettes59, photoBarSucettes2, PHOTO_MUR, SLUG_BOITE, ficheBoite, SLUG, NOM, PRIX, ACHAT, SUCETTES, ARTICLE_ID, fiche, article, creerBarSucettes };
