/* Centres de table fleuris à la location (Jean-Luc, 2026-12-12) : la fiche « decoration » (devenue « Centre de table » au
   back-office, 5 € TTC) prend 3 tailles au choix : petite composition 15 € TTC, composition moyenne 30 € TTC, grande composition
   haute ou chandelier fleuri 50 € TTC. Minimum 5 (règle des produits à l'unité). Fleurs artificielles haut de gamme.
   Rubrique principale Mobilier et matériel à la location, section « Décoration » ; reste aussi dans Les indispensables
   (adresse /indispensables/decoration gardée). Une seule fois (_migr/centresDeTable1) ; ensuite tout se retouche au back-office.
   Sources des photos (Pexels, licence libre, aucune image générée, aucun texte ni logo) :
   - chandelier-fleuri.webp : Pexels 6794604
   - composition-moyenne-roses.webp : Pexels 10970554
   - petite-composition-rose.webp : Pexels 32384999 (recadrée à droite)
   - composition-blanche-bougies.webp : Pexels 29040917
   La 1re photo (/site/c/materiel/decoration.webp) était déjà sur la fiche. */
const SLUG = 'decoration';
const RUB = 'mobilier-a-la-location';
const D = '/site/c/centres-de-table/';

const PHOTOS = [
  { src: D + 'chandelier-fleuri.webp', alt: 'Grand centre de table : chandelier argenté fleuri de roses et d’hortensias roses' },
  { src: D + 'composition-moyenne-roses.webp', alt: 'Centre de table moyen : roses mauves et blanches entre deux bougies' },
  { src: D + 'petite-composition-rose.webp', alt: 'Centre de table de roses roses et gypsophile sur une table dressée' },
  { src: D + 'composition-blanche-bougies.webp', alt: 'Couronne de fleurs blanches autour de bougies sur une table ronde' },
];

const EXTRAIT = 'Des tables fleuries qui ne fanent jamais : nos centres de table en fleurs artificielles haut de gamme, livrés et installés pour sublimer votre réception.';

const SOUS_PHOTO = [
  '**CENTRES DE TABLE FLEURIS – À LA LOCATION**', '',
  'Sublimez vos tables sans le souci des fleurs fraîches. Nos centres de table sont composés de fleurs artificielles haut de gamme, au toucher et aux couleurs si naturels qu’on s’y méprend. Ils restent impeccables du début à la fin de votre événement, sans faner et sans allergie.', '',
  '**TROIS TAILLES AU CHOIX**',
  '- **Petite composition – 15 € TTC** : un bouquet bas et délicat, parfait pour les tables de 4 à 6 personnes, les mange-debout ou les buffets.',
  '- **Composition moyenne – 30 € TTC** : une composition généreuse de roses, pivoines et feuillages qui habille une table ronde de 8 à 10 invités.',
  '- **Grande composition haute ou chandelier fleuri – 50 € TTC** : un bouquet en hauteur ou un chandelier fleuri, l’effet « waouh » des mariages et des galas.', '',
  '- Compositions élégantes : roses, pivoines, hortensias et feuillages',
  '- Plusieurs styles : champêtre, chic blanc et or, bohème, coloré',
  '- Hauteur étudiée pour que vos invités se voient et se parlent',
  '- Livrés, installés sur vos tables puis repris par notre équipe',
  '- Idéal pour mariages, anniversaires, baptêmes, galas et soirées d’entreprise', '',
  'Dites-nous le thème et les couleurs de votre réception, nous vous proposons les compositions assorties.',
];

const GROUPES = [{ id: 'taille', titre: 'Taille de la composition', radio: true, max: 1, exact: true, options: [
  { id: 'petite', label: 'Petite composition · 15 € TTC', supCents: 0 },
  { id: 'moyenne', label: 'Composition moyenne · 30 € TTC', supCents: 1500 },
  { id: 'grande', label: 'Grande composition haute ou chandelier fleuri · 50 € TTC', supCents: 3500 },
] }];

const SECTIONS = [{ titre: 'Nos trois tailles', note: null, apres: null, paragraphes: [], items: [
  'Petite composition : 15 € TTC',
  'Composition moyenne : 30 € TTC',
  'Grande composition haute ou chandelier fleuri : 50 € TTC',
] }];

async function initCentresDeTable(store) {
  if (await store.get('_migr/centresDeTable1')) return;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const ancienne = p.rubrique || 'indispensables';
    const autres = [...new Set([...(p.autresRubriques || []), ancienne].filter(x => x && x !== RUB))];
    const garde = (p.photos || []).filter(x => x && x.src && !String(x.src).startsWith(D)).slice(0, 1);
    const details = (p.details || []).filter(d => !/Hors frais de livraison/i.test(d));
    await store.set('produits/' + SLUG, { ...p,
      titre: 'Centres de table fleuris', rubrique: RUB, autresRubriques: autres, rangement: 'decoration',
      rangements: { ...(p.rangements || {}), [RUB]: 'decoration', ...(ancienne !== RUB && p.rangement ? { [ancienne]: p.rangement } : {}) },
      prixCents: 1500, prixTexte: null, prixAffiche: null, unite: 'composition', min: 5, minimumTexte: null, tva: 20,
      groupes: GROUPES, variantes: [], extrait: EXTRAIT, description: [EXTRAIT], sousPhoto: SOUS_PHOTO, sousPhotoAuto: false,
      sections: SECTIONS, details: ['Hors frais de livraison.', ...details], photos: [...garde, ...PHOTOS],
      statut: p.statut === 'masque' ? 'visible' : p.statut, aCompleter: false,
      seoTitre: 'Location centres de table fleuris | Magnolia Traiteur',
      seoDescription: 'Louez nos centres de table en fleurs artificielles haut de gamme : roses, pivoines, hortensias. Livrés et installés pour mariages et réceptions. Devis rapide.',
      seoAuto: undefined, updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + RUB);
  if (r) {
    const ordre = (r.ordreSections || []).filter(k => k !== 'decoration');
    const i = ordre.indexOf('divers');
    if (i < 0) ordre.push('decoration'); else ordre.splice(i, 0, 'decoration');
    await store.set('rubriques/' + RUB, { ...r, ordreSections: ordre, titresSections: { ...(r.titresSections || {}), decoration: 'Décoration' } });
  }
  await store.set('_migr/centresDeTable1', { at: new Date().toISOString(), fiche: !!p });
}

module.exports = { initCentresDeTable, SLUG, PHOTOS };
