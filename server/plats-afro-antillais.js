'use strict';
/* Plats et sauces afro-antillais manquants (Jean-Luc, 2026-12-25) : poisson braisé, riz djondjon, crevettes antillaises,
   sauce chien (pour « sauce créole ») et sauce arachide (pour « sauce africaine »). Le « poulet braisé » demandé par la cliente
   est remplacé par la cuisse de poulet boucané, déjà au catalogue.
   - Prix de vente TTC relevés sur des cartes de restaurants et de traiteurs, un peu au-dessus du marché (consigne de Jean-Luc).
     Prix d'achat en TTC (coutCents), 🔒 jamais montrés au client.
   - Photos : vraies photos Pexels, sources dans data/credits-photos.md.
   - Fiches créées une fois (_migr/platsAfroAntillais1) ; une fiche déjà là avec un prix n'est jamais réécrite.
   - Ajout unique au devis D-2026-0326 (_migr/platsAfroDevis1), seulement s'il est encore en brouillon ; rien n'est envoyé. */

const SEC = require('../public/js/devis-sections.js');

const MIN = 5, TVA = 10;
const P = '/site/c/plats-afro-antillais/';
const NUMERO = 'D-2026-0326', PARTS = 70; /* même quantité que les autres plats de ce devis */
const BOUCANE = 'cuisse-de-poulet-boucane-antillais';

const PRODUITS = [
  {
    slug: 'poisson-braise-300-g', sous: 'buffet-africain', rangement: 'plats', ordre: 169.5,
    titre: 'Poisson braisé (300 g)', prixCents: 1800, coutCents: 1170,
    extrait: 'Le poisson braisé est un grand classique des maquis d’Afrique de l’Ouest : un poisson mariné à l’ail, au gingembre, au citron et aux épices, puis braisé jusqu’à ce que la peau soit dorée et la chair fondante.',
    sousPhoto: ['Mariné puis braisé, notre poisson garde une chair tendre sous une peau dorée et parfumée. Il se sert avec de l’alloco, de l’attiéké ou du riz, et une sauce à part pour que chacun dose le piment à son goût.'],
    allergenes: ['Poissons', 'Céleri', 'Moutarde'],
    photos: [['poisson-braise-sauce-riz', 'Poisson entier braisé servi avec une sauce rouge pimentée'], ['poisson-braise-trois-sauces', 'Poisson braisé, oignons et poivrons, avec trois sauces'], ['poisson-braise-citron', 'Poisson braisé aux épices et au citron']],
  },
  {
    slug: 'riz-djondjon-200-g', sous: 'buffet-antillais', rangement: 'accompagnements', ordre: 437.5,
    titre: 'Riz djondjon (200 g)', prixCents: 590, coutCents: 384,
    extrait: 'Le riz djondjon est la spécialité de fête d’Haïti : un riz cuit dans le bouillon de petits champignons noirs séchés, les djondjons, qui lui donnent sa couleur noire et son parfum boisé.',
    sousPhoto: ['Le riz des grandes occasions en Haïti. Les champignons djondjon infusent dans l’eau de cuisson : le riz devient noir, avec un goût boisé et profond. Il accompagne le poulet, le poisson et les crevettes.'],
    allergenes: ['Crustacés', 'Céleri'],
    photos: [['riz-noir-bol', 'Bol de riz noir']],
  },
  {
    slug: 'crevettes-antillaises-250-g', sous: 'buffet-antillais', rangement: 'plats', ordre: 425.5,
    titre: 'Crevettes antillaises (250 g)', prixCents: 1740, coutCents: 1131,
    extrait: 'Des crevettes décortiquées mijotées dans une sauce créole : tomate, oignon, ail, thym, citron vert et une pointe de piment.',
    sousPhoto: ['Des crevettes généreuses dans une sauce créole parfumée au thym et au citron vert, relevée sans excès. À servir avec du riz blanc ou du riz djondjon.'],
    allergenes: ['Crustacés', 'Céleri', 'Sulfites'],
    photos: [['crevettes-sauce-creole-poele', 'Crevettes mijotées dans une sauce tomate relevée'], ['crevettes-epicees-sauce', 'Crevettes en sauce épicée et persil frais'], ['crevettes-mijotees-sauce', 'Crevettes mijotées servies dans une poêle en fonte']],
  },
  {
    slug: 'sauce-chien-50-g', sous: 'buffet-antillais', rangement: 'accompagnements', ordre: 438.5,
    titre: 'Sauce chien (50 g)', prixCents: 160, coutCents: 104,
    extrait: 'La sauce créole par excellence : cive, oignon, ail, persil, citron vert, huile et une pointe de piment. Fraîche et citronnée, elle accompagne grillades, poissons et crevettes.',
    sousPhoto: ['L’incontournable des tables antillaises, servie à part, pour les poissons, le poulet boucané, les crevettes et les accras. 50 g par personne.'],
    allergenes: ['Sulfites'],
    photos: [['sauce-chien-bocal', 'Sauce aux herbes, piment et huile dans un bocal'], ['sauce-chien-preparation', 'Préparation d’une sauce aux herbes, oignon et piment']],
  },
  {
    slug: 'sauce-arachide-100-g', sous: 'buffet-africain', rangement: 'accompagnements', ordre: 169.6,
    titre: 'Sauce africaine à l’arachide (100 g)', prixCents: 230, coutCents: 150,
    extrait: 'La sauce arachide, ou sauce mafé, est l’une des sauces les plus connues d’Afrique de l’Ouest : pâte d’arachide, tomate, oignon et ail, mijotés jusqu’à obtenir une sauce onctueuse. Contient de l’arachide (cacahuète).',
    sousPhoto: ['Appelée mafé au Sénégal et tiguadégué au Mali, cette sauce onctueuse et douce se sert chaude, à part, avec le riz, le poulet et l’alloco. 100 g par personne.', '', '**Allergie** : contient de l’arachide (cacahuète). Prévenez vos invités.'],
    allergenes: ['Arachides', 'Céleri'],
    photos: [['sauce-arachide-bol', 'Bol de sauce onctueuse à l’arachide']],
  },
];

function fiche(x, now) {
  const prix = (x.prixCents / 100).toFixed(2).replace('.', ',') + ' € TTC';
  const nom = x.titre.replace(/ \(\d+ g\)$/, '');
  return {
    id: x.slug, slug: x.slug, rubrique: 'saveurs-du-monde', autresRubriques: [], sous: x.sous, autresSous: [], rangement: x.rangement,
    titre: x.titre, prixCents: x.prixCents, coutCents: x.coutCents, prixTexte: null, unite: 'portion', min: MIN, minimumTexte: `Minimum de commande : ${MIN} portions`,
    extrait: x.extrait, description: [x.extrait], sousPhoto: x.sousPhoto.slice(), sousPhotoAuto: false,
    seoTitre: `${nom} | Magnolia Traiteur`,
    seoDescription: `${nom} préparé par notre traiteur, livré prêt à servir. ${prix} la portion, dès ${MIN} portions. Livraison 7 j/7.`,
    photos: x.photos.map(([f, alt]) => ({ src: P + f + '.webp', alt })), video: null,
    groupes: [], variantes: [], sections: [], details: [],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
    ordre: x.ordre, statut: 'visible', maison: true, tva: TVA, regime: '', aCompleter: false,
    allergenes: x.allergenes.slice(), allergenesAuto: false, fournisseurs: [],
    creeLe: now, createdAt: now, updatedAt: now,
  };
}

async function creerPlatsAfroAntillais(store) {
  if (await store.get('_migr/platsAfroAntillais1')) return false;
  const now = new Date().toISOString(), crees = [];
  for (const x of PRODUITS) {
    if ((await store.get('produits/' + x.slug))?.prixCents != null) continue;
    await store.set('produits/' + x.slug, fiche(x, now));
    crees.push(x.slug);
  }
  await store.set('_migr/platsAfroAntillais1', { at: now, crees });
  return true;
}

const ligneDe = p => ({
  designation: p.titre, detail: p.extrait || '', qte: PARTS, unite: p.unite || 'portion',
  puCents: p.prixCents, coutCents: p.coutCents ?? null, tva: p.tva ?? TVA, produit: p.slug,
});

/* insère les nouvelles lignes derrière un produit déjà présent, sinon à la fin de la première section du devis */
function inserer(lignes, apres, nouvelles) {
  let i = lignes.findIndex(l => l.produit === apres);
  if (i < 0) {
    const t = lignes.findIndex((l, k) => k > 0 && l.type === 'titre');
    i = (t < 0 ? lignes.length : t) - 1;
  }
  return [...lignes.slice(0, i + 1), ...nouvelles, ...lignes.slice(i + 1)];
}

async function ajouterAuDevis(store) {
  if (await store.get('_migr/platsAfroDevis1')) return false;
  const now = new Date().toISOString();
  const trouve = (await store.list('devis')).find(x => x.data?.numero === NUMERO && !['facture', 'avoir'].includes(x.data.type));
  let ajoutes = [], raison = '';
  if (!trouve) raison = 'devis introuvable';
  else if (trouve.data.statut !== 'brouillon') raison = 'devis plus en brouillon';
  else {
    const v = trouve.data, deja = new Set((v.lignes || []).map(l => l.produit).filter(Boolean));
    const lignes = async slugs => (await Promise.all(slugs.filter(s => !deja.has(s)).map(s => store.get('produits/' + s)))).filter(p => p?.prixCents != null).map(ligneDe);
    const africain = await lignes(['poisson-braise-300-g']);
    const antillais = await lignes(['riz-djondjon-200-g', BOUCANE, 'crevettes-antillaises-250-g', 'sauce-chien-50-g', 'sauce-arachide-100-g']);
    ajoutes = [...africain, ...antillais].map(l => l.produit);
    if (ajoutes.length) await store.set('devis/' + trouve.id, { ...v, lignes: inserer(inserer(v.lignes || [], 'poulet-yassa-300-g', africain), 'riz-blanc', antillais), updatedAt: now });
  }
  await store.set('_migr/platsAfroDevis1', { at: now, ajoutes, raison });
  return ajoutes.length > 0;
}

/* « Pour les autres, 135 portions, parce que tout le monde en prendra » (Jean-Luc, 2026-12-25) : accompagnements et sauces de ce devis,
   une seule fois, seulement en brouillon et seulement les lignes restées à 70 (une quantité retapée à la main est gardée) */
const PARTS_TOUS = 135;
const POUR_TOUS = new Set(['alloco-300g-pers', 'riz-blanc', 'riz-djondjon-200-g', 'sauce-chien-50-g', 'sauce-arachide-100-g']);
async function quantitesDuDevis(store) {
  if (await store.get('_migr/platsAfroDevis2')) return false;
  const now = new Date().toISOString(), changes = [];
  const trouve = (await store.list('devis')).find(x => x.data?.numero === NUMERO && !['facture', 'avoir'].includes(x.data.type));
  if (trouve?.data.statut === 'brouillon') {
    const lignes = (trouve.data.lignes || []).map(l => {
      if (!POUR_TOUS.has(l.produit) || Number(l.qte) !== PARTS) return l;
      changes.push(l.produit);
      return { ...l, qte: PARTS_TOUS };
    });
    if (changes.length) await store.set('devis/' + trouve.id, { ...trouve.data, lignes, updatedAt: now });
  }
  await store.set('_migr/platsAfroDevis2', { at: now, changes, statut: trouve?.data.statut || 'introuvable' });
  return changes.length > 0;
}

/* Rubriques « Plats », « Accompagnements », « Sauces » à la place de « Buffet & cocktail », personnel sorti d'« Options »
   vers « Personnel », et quantités de Jean-Luc (2026-12-25) : 40 de chaque plat, alloco et riz blanc à 75. Une fois, en brouillon ;
   une quantité retapée à la main est gardée. */
const QUANTITES = {
  'thiebou-dien-300-g': [PARTS, 40], 'poulet-yassa-300-g': [PARTS, 40], 'poisson-braise-300-g': [PARTS, 40], [BOUCANE]: [PARTS, 40], 'crevettes-antillaises-250-g': [PARTS, 40],
  'alloco-300g-pers': [PARTS_TOUS, 75], 'riz-blanc': [PARTS_TOUS, 75],
};
const requantifier = l => { const q = QUANTITES[l.produit]; return q && Number(l.qte) === q[0] ? { ...l, qte: q[1] } : l; };
const estPersonnel = l => l.type !== 'titre' && !!(l.personnel || /^(personnel|serveu|ma[iî]tre d.h[oô]tel)/i.test(String(l.designation || '')));
const personnelAPart = lignes => lignes.filter(estPersonnel).reduce((L, l) => SEC.inserer(L, l, 'personnel'), lignes.filter(l => !estPersonnel(l)));
const ACCOMPAGNEMENTS = new Set(['alloco-300g-pers', 'riz-blanc', 'riz-djondjon-200-g']);
const SAUCES = new Set(['sauce-chien-50-g', 'sauce-arachide-100-g', 'piment-fort-pot-de-90-grammes']);
function enRubriques(lignes) {
  const i = lignes.findIndex(l => SEC.estTitre(l) && SEC.cleTitre(l) === 'buffet');
  if (i < 0) return lignes;
  let j = i + 1; while (j < lignes.length && !SEC.estTitre(lignes[j])) j++;
  const G = { Plats: [], Accompagnements: [], Sauces: [] };
  for (const l of lignes.slice(i + 1, j)) G[ACCOMPAGNEMENTS.has(l.produit) ? 'Accompagnements' : SAUCES.has(l.produit) ? 'Sauces' : 'Plats'].push(l);
  const bloc = Object.entries(G).flatMap(([designation, L]) => L.length ? [{ type: 'titre', designation }, ...L] : []);
  return [...lignes.slice(0, i), ...bloc, ...lignes.slice(j)];
}
async function rubriquesDuDevis(store) {
  if (await store.get('_migr/platsAfroDevis3')) return false;
  const now = new Date().toISOString();
  const trouve = (await store.list('devis')).find(x => x.data?.numero === NUMERO && !['facture', 'avoir'].includes(x.data.type));
  const fait = trouve?.data.statut === 'brouillon';
  if (fait) {
    const lignes = personnelAPart(enRubriques(trouve.data.lignes || [])).map(requantifier);
    await store.set('devis/' + trouve.id, { ...trouve.data, lignes, updatedAt: now });
  }
  await store.set('_migr/platsAfroDevis3', { at: now, fait, statut: trouve?.data.statut || 'introuvable' });
  return fait;
}

/* Suite du même jour : les deux sauces à 70 (« 135 c'est beaucoup trop ») et le riz djondjon à 75. Une fois, en brouillon, lignes restées à 135.
   (2e passage : un écran ouvert avait réenregistré les sauces à 135 juste après le premier, _migr/platsAfroDevis4.) */
const QUANTITES_2 = { 'riz-djondjon-200-g': 75, 'sauce-chien-50-g': 70, 'sauce-arachide-100-g': 70 };
async function quantitesFinales(store) {
  if (await store.get('_migr/platsAfroDevis5')) return false;
  const now = new Date().toISOString(), changes = [];
  const trouve = (await store.list('devis')).find(x => x.data?.numero === NUMERO && !['facture', 'avoir'].includes(x.data.type));
  if (trouve?.data.statut === 'brouillon') {
    const lignes = (trouve.data.lignes || []).map(l => {
      if (!QUANTITES_2[l.produit] || Number(l.qte) !== PARTS_TOUS) return l;
      changes.push(l.produit);
      return { ...l, qte: QUANTITES_2[l.produit] };
    });
    if (changes.length) await store.set('devis/' + trouve.id, { ...trouve.data, lignes, updatedAt: now });
  }
  await store.set('_migr/platsAfroDevis5', { at: now, changes, statut: trouve?.data.statut || 'introuvable' });
  return changes.length > 0;
}

module.exports = { quantitesFinales, enRubriques, rubriquesDuDevis, PRODUITS, NUMERO, PARTS, PARTS_TOUS, BOUCANE, fiche, creerPlatsAfroAntillais, ajouterAuDevis, quantitesDuDevis };
