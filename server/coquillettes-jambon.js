'use strict';
/* Coquillettes jambon (Jean-Luc, 2026-12-25) : fiche dictée à Barbara mais dont la carte n'a jamais été validée.
   - La carte Magnolia, 7,90 € TTC la portion de 300 g, minimum 5 (règle des produits à l'unité). Prix d'achat inconnu.
   - MASQUÉE : Jean-Luc regarde les photos puis la met en ligne lui-même.
   - 3 vraies photos Pexels copiées dans le site, sources dans data/credits-photos.md.
   Créée une fois (_migr/coquillettesJambon1), sauf si une fiche « coquillettes … jambon » existe déjà. */
const AL = require('./allergenes');

const SLUG = 'coquillettes-jambon';
const DOSSIER = '/site/c/coquillettes-jambon/';
const PHOTOS = [
  { src: DOSSIER + 'coquillettes-bol.webp', alt: 'Bol de coquillettes crémeuses au jambon grillé' },
  { src: DOSSIER + 'coquillettes-gros-plan.webp', alt: 'Coquillettes crémeuses et dés de jambon grillé, gros plan' },
  { src: DOSSIER + 'coquillettes-assiette.webp', alt: 'Assiette de coquillettes au jambon et chapelure dorée' },
];

function fiche(now) {
  const f = {
    id: SLUG, slug: SLUG, rubrique: 'carte-magnolia', autresRubriques: [], sous: '', autresSous: [], rangement: 'plats',
    titre: 'Coquillettes jambon', prixCents: 790, coutCents: null, unite: 'portion', min: 5, contenuPortion: '300 g',
    extrait: '', description: [], photos: PHOTOS.map(p => ({ ...p })), video: null,
    groupes: [], variantes: [], sections: [], details: [],
    statut: 'masque', maison: true, tva: 10, regime: '',
    creeLe: now, createdAt: now, updatedAt: now,
  };
  f.allergenes = AL.allergenesProbables(f);
  f.allergenesAuto = true;
  return f;
}

async function creerCoquillettes(store) {
  if (await store.get('_migr/coquillettesJambon1')) return false;
  const now = new Date().toISOString();
  const deja = (await store.list('produits')).some(d => /coquillette/i.test(d.data?.titre || '') && /jambon/i.test(d.data?.titre || ''));
  if (!deja) await store.set('produits/' + SLUG, fiche(now));
  await store.set('_migr/coquillettesJambon1', { at: now, cree: !deja });
  return !deja;
}

module.exports = { SLUG, fiche, creerCoquillettes };
