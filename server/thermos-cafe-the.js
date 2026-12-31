'use strict';
/* Thermos pour café et thé, 4 litres, à la location (Jean-Luc, 2026-12-31) : 49 € TTC la location.
   Rubrique Mobilier et matériel à la location, section Matériel de cuisine & de service, minimum 1.
   Café et thé non compris (location du matériel seul). Prix d'achat 10 € TTC (Jean-Luc, 2026-12-31 ; coutCents, 🔒 jamais montré au client).
   Photo Pexels 18842943, source dans data/credits-photos.md.
   Créée une fois (_migr/thermosCafeThe1) ; une fiche déjà là n'est jamais réécrite. */

const SLUG = 'thermos-cafe-the-4-litres';
const NOM = 'Thermos pour café et thé 4 litres';
const PRIX = 4900;
const ACHAT = 1000;

const EXTRAIT = 'Thermos professionnel en inox de 4 litres, pour servir le café ou le thé bien chaud pendant votre réception. 49 € TTC la location.';

const fiche = (now, ref) => ({
  id: SLUG, slug: SLUG, rubrique: 'mobilier-a-la-location', autresRubriques: [], rangement: 'materiel',
  titre: NOM, statut: 'visible', prixCents: PRIX, coutCents: ACHAT, tva: 20,
  prixTexte: null, unite: 'location', min: 1, minimumTexte: null, aCompleter: false,
  extrait: EXTRAIT, description: [EXTRAIT],
  sousPhoto: [
    'Pour un petit-déjeuner, une pause café ou une fin de repas : notre thermos professionnel en inox garde vos boissons au chaud, sans branchement électrique. Prévoyez un thermos pour le café et un autre pour le thé ou l’eau chaude.',
    '',
    '**INFOS CLÉS**',
    '- **Capacité** : 4 litres, soit environ 25 tasses de 15 cl.',
    '- **Tarif** : 49 € TTC la location d’un thermos.',
    '- **Café et thé** : non compris dans la location.',
  ],
  sousPhotoAuto: false,
  photos: [{ src: '/site/c/materiel/thermos-inox-4-litres.webp', alt: 'Grand thermos professionnel en inox et tasses blanches pour servir le café et le thé' }],
  sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [], items: ['Thermos professionnel en inox', 'Contenance : 4 litres', 'Pour café, thé ou eau chaude', 'Prix : 49 € TTC la location'] }],
  details: ['Hors frais de livraison.', ...(ref?.details || []).filter(d => /caution/i.test(d))],
  ordre: (ref?.ordre ?? 318) + 0.01,
  seoTitre: 'Location thermos café et thé 4 L | Magnolia Traiteur',
  seoDescription: 'Louez un thermos professionnel en inox de 4 litres pour le café et le thé de votre événement. 49 € TTC, livraison en Île-de-France.',
  createdAt: now, updatedAt: now,
});

async function creerThermos(store) {
  if (await store.get('_migr/thermosCafeThe1')) return false;
  const now = new Date().toISOString();
  const cree = !(await store.get('produits/' + SLUG));
  if (cree) await store.set('produits/' + SLUG, fiche(now, await store.get('produits/bouilloire-electrique-inox-1-5-l')));
  await store.set('_migr/thermosCafeThe1', { at: now, cree });
  return cree;
}

/* La fiche était déjà en ligne sans prix d'achat : posé une fois, sans écraser un prix d'achat tapé au back-office. */
async function achatThermos(store) {
  if (await store.get('_migr/thermosAchat1')) return false;
  const p = await store.get('produits/' + SLUG);
  const fait = !!p && !p.coutCents;
  if (fait) await store.set('produits/' + SLUG, { ...p, coutCents: ACHAT, updatedAt: new Date().toISOString() });
  await store.set('_migr/thermosAchat1', { at: new Date().toISOString(), fait });
  return fait;
}

module.exports = { SLUG, NOM, PRIX, ACHAT, fiche, creerThermos, achatThermos };
