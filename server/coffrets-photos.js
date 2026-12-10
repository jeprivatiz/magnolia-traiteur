'use strict';
/* Coffrets à partager : photos de Jean-Luc sur fond blanc (2026-11-30).
   Ses 9 photos de coffrets en bois (plateau de bonbons compris) ont été détourées et posées sur un fond blanc uni,
   sans retouche des aliments. Chaque fiche reçoit sa photo en premier et une description qui décrit
   exactement ce qu'on voit sur la photo, case par case, pour que le client se projette sur ce qu'il reçoit.
   Le « Plateau de bonbons » est créé (90 € TTC, achat 30 € HT), dans les desserts sucrés et les coffrets.
   Une seule fois (_migr/coffretsFondBlanc1). */

const D = '/site/c/coffrets/';
/* anciennes photos communes ou provisoires retirées des fiches concernées */
const ANCIENNES = new Set([
  '/site/c/coffret-bois-9-cases.webp', '/site/c/coffret-mexicain.webp', '/site/c/cocktail7-photos/mini-clubs.webp.webp',
  'https://images.pexels.com/photos/2992308/pexels-photo-2992308.jpeg?auto=compress&cs=tinysrgb&w=1600',
]);

const POUR = 'Pour 8 à 10 personnes.';
const COFFRETS = [
  {
    slugs: ['coffret-mexicain'], photo: 'coffret-mexicain-fond-blanc-2.webp',
    alt: 'Coffret mexicain en bois de 9 cases : guacamole, pico de gallo, mini tacos, ailes de poulet, croquettes et chips de tortilla',
    extrait: 'Guacamole, pico de gallo, mini tacos garnis, ailes de poulet grillées, croquettes de poulet panées et chips de tortilla. ' + POUR,
    cases: ['Un coffret en bois de 9 cases aux couleurs du Mexique :', '',
      '- **Guacamole**, en deux cases',
      '- **Pico de gallo** : tomates, oignons rouges et coriandre, en deux cases',
      '- **Mini tacos garnis** de bœuf épicé et de légumes, en deux cases',
      '- **Ailes de poulet grillées** et marinées',
      '- **Croquettes de poulet** panées',
      '- **Chips de tortilla**'],
  },
  {
    slugs: ['coffret-fruits-frais', 'coffret-de-fruits-frais-pour-8-10-pers'], photo: 'coffret-fruits-frais-fond-blanc-2.webp',
    alt: 'Coffret de fruits frais en bois de 9 cases : ananas, fraises, raisin, mangue, melon, clémentines, myrtilles et framboises',
    extrait: 'Ananas, fraises, raisin blanc, raisin noir, mangue, billes de melon, clémentines, myrtilles et framboises, prêts à déguster. ' + POUR,
    cases: ['Un coffret en bois de 9 cases, un fruit par case, prêt à déguster :', '',
      '- **Ananas** en morceaux',
      '- **Fraises**',
      '- **Raisin blanc**',
      '- **Raisin noir**',
      '- **Mangue** taillée',
      '- **Billes de melon**',
      '- **Quartiers de clémentine**',
      '- **Myrtilles**',
      '- **Framboises**', '',
      'Selon la saison, un fruit peut être remplacé par un autre fruit frais.'],
  },
  {
    slugs: ['coffret-crudites-bio-du-jardin'], photo: 'coffret-crudites-fond-blanc-2.webp',
    alt: 'Coffret de crudités en bois de 9 cases : olives, poivrons farcis, poivrons grillés, tomates cerises, concombre, chou-fleur, radis, champignons et carottes',
    extrait: 'Olives noires, poivrons farcis au fromage frais, poivrons grillés, tomates cerises, concombre, chou-fleur, radis, champignons et bâtonnets de carotte. ' + POUR,
    cases: ['Un coffret en bois de 9 cases de légumes à croquer :', '',
      '- **Olives noires**',
      '- **Mini poivrons farcis** au fromage frais',
      '- **Poivrons grillés** marinés',
      '- **Tomates cerises**',
      '- **Concombre** en bâtonnets',
      '- **Chou-fleur** en fleurettes',
      '- **Radis** roses',
      '- **Champignons**',
      '- **Bâtonnets de carotte**'],
  },
  {
    slugs: ['coffret-fromages-de-nos-regions'], photo: 'coffret-fromages-fond-blanc-2.webp',
    alt: 'Plateau de fromages en bois de 9 cases : raisins, bleu, tomme, camembert, comté, brie et mimolette',
    extrait: 'Raisin blanc et noir, bleu, tomme, camembert, comté, brie et mimolette, avec cerneaux de noix et roquette. ' + POUR,
    cases: ['Un plateau en bois de 9 cases, fromages déjà taillés :', '',
      '- **Raisin blanc**',
      '- **Bleu** en dés',
      '- **Tomme** en tranches',
      '- **Camembert** et cerneaux de noix',
      '- **Comté** en lamelles',
      '- **Fromage à pâte pressée** en dés',
      '- **Mimolette** en dés',
      '- **Brie**, en étoile sur la roquette',
      '- **Raisin noir**'],
  },
  {
    slugs: ['coffret-chinois-aux-neuf-saveurs'], photo: 'coffret-chinois-fond-blanc-2.webp',
    alt: 'Coffret chinois en bois de 9 cases : nems, raviolis frits, boulettes laquées, crevettes tempura, salade de chou, gyozas, pâtés impériaux, samoussas et bouchées vapeur',
    extrait: 'Nems, raviolis frits, boulettes laquées, crevettes tempura, salade de chou à la menthe, gyozas grillés, pâtés impériaux, samoussas et bouchées vapeur. ' + POUR,
    cases: ['Un coffret en bois de 9 cases, une spécialité par case :', '',
      '- **Nems** et citron',
      '- **Raviolis frits**',
      '- **Boulettes laquées**',
      '- **Crevettes tempura**',
      '- **Salade de chou** et carottes à la menthe',
      '- **Gyozas** grillés',
      '- **Pâtés impériaux**',
      '- **Samoussas**',
      '- **Bouchées vapeur** et citron vert'],
  },
  {
    slugs: ['coffret-italien-mamma-mia'], photo: 'coffret-italien-fond-blanc-2.webp',
    alt: 'Coffret italien en bois de 9 cases : fromage, arancini, jambon cru, mozzarella, saumon mariné, tomates cerises et poivrons farcis',
    extrait: 'Dés de fromage, arancini, jambon cru et mozzarella, boulettes aux herbes, billes de mozzarella au pesto, jambon de Parme, tomates cerises, saumon mariné et poivrons farcis. ' + POUR,
    cases: ['Un coffret en bois de 9 cases aux saveurs d’Italie :', '',
      '- **Dés de fromage** sur roquette',
      '- **Arancini** dorés',
      '- **Jambon cru et mozzarella** en dés, sur roquette',
      '- **Boulettes aux herbes**',
      '- **Billes de mozzarella** au pesto et basilic',
      '- **Jambon de Parme** et piments doux',
      '- **Tomates cerises**',
      '- **Saumon mariné** aux herbes',
      '- **Mini poivrons farcis** au fromage frais, sur roquette'],
  },
  {
    slugs: ['coffret-libanais-du-chef-leon'], photo: 'coffret-libanais-fond-blanc-2.webp',
    alt: 'Coffret libanais en bois de 9 cases : sambousek, feuilles de vigne, kebbé, houmous, falafels, shawarma, taboulé et salade de lentilles',
    extrait: 'Sambousek, feuilles de vigne, kebbé, houmous, falafels, fatayer, shawarma roulé, taboulé et salade de lentilles aux pistaches. ' + POUR,
    cases: ['Un coffret en bois de 9 cases de mezzés libanais :', '',
      '- **Sambousek**',
      '- **Feuilles de vigne** farcies et citron',
      '- **Kebbé** et citron',
      '- **Houmous**',
      '- **Falafels** et tomate',
      '- **Fatayer**',
      '- **Shawarma** roulé et cornichons',
      '- **Taboulé**',
      '- **Salade de lentilles** aux pistaches'],
  },
  {
    slugs: ['le-coffret-antillais-saveurs-pays', 'coffret-antillais-pour-10-pers'], photo: 'coffret-antillais-fond-blanc-2.webp',
    alt: 'Coffret antillais en bois de 9 cases : accras, tomates cerises, boudins créoles, pâtés salés et sauce pimentée',
    extrait: 'Accras, boudins créoles, pâtés salés, tomates cerises et un pot de sauce pimentée maison. ' + POUR,
    cases: ['Un coffret en bois de 9 cases aux saveurs des Antilles :', '',
      '- **Accras**, en deux cases',
      '- **Boudins créoles**, en deux cases',
      '- **Pâtés salés**, en trois cases',
      '- **Tomates cerises**',
      '- **Sauce pimentée** maison, en pot'],
  },
];

const BONBONS_EXTRAIT = 'Un coffret rond de 7 compartiments : pastilles à l’orange, bananes, oursons, billes colorées, bouteilles de cola, langues acidulées et un mélange au centre. 3 kg de bonbons, pour 10 à 12 personnes.';
const BONBONS_ALT = 'Coffret rond de bonbons en 7 compartiments : pastilles, bananes, oursons, billes, bouteilles de cola et langues acidulées';
const BONBONS_LIGNE_3KG = 'Le coffret contient **3 kg de bonbons**.';
const BONBONS = {
  id: 'plateau-de-bonbons', slug: 'plateau-de-bonbons', rubrique: 'douceurs', autresRubriques: [] /* seulement dans les douceurs (Jean-Luc, 2026-12-10) */,
  titre: 'Coffret de bonbons pour 10 à 12 personnes', prixCents: 7900, prixTexte: '79,00 € TTC', unite: 'coffret', min: 1, minimumTexte: 'Pour 10 à 12 personnes',
  extrait: BONBONS_EXTRAIT,
  sousPhoto: [BONBONS_LIGNE_3KG, '', 'Un coffret de bonbons à partager, pour le dessert, un anniversaire ou un buffet d’enfants :', '',
    '- **Pastilles** à l’orange',
    '- **Bananes**',
    '- **Oursons** bleus',
    '- **Billes** colorées',
    '- **Bouteilles de cola** sucrées',
    '- **Langues acidulées**',
    '- **Un mélange** de bonbons au centre'],
  photos: [{ src: D + 'plateau-de-bonbons-fond-blanc-2.webp', alt: BONBONS_ALT }],
  video: null, groupes: [], variantes: [], sections: [], details: [],
  regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
  ordre: 60, statut: 'visible', maison: true, tva: 10,
  /* achat 30 € HT, stocké TTC comme au back-office */
  coutCents: 3300, allergenes: [], rangement: 'desserts', rangements: { douceurs: 'desserts' },
};

async function initCoffretsFondBlanc(store) {
  if (await store.get('_migr/coffretsFondBlanc1')) return;
  const faits = [];
  for (const c of COFFRETS) {
    for (const slug of c.slugs) {
      const p = await store.get('produits/' + slug);
      if (!p) continue;
      const src = D + c.photo;
      const autres = (p.photos || []).filter(x => { const s = (x && x.src) || x; return s !== src && !ANCIENNES.has(s); });
      await store.set('produits/' + slug, {
        ...p, photos: [{ src, alt: c.alt }, ...autres],
        extrait: c.extrait, description: [c.extrait], sousPhoto: c.cases, sousPhotoAuto: false,
        updatedAt: new Date().toISOString(),
      });
      faits.push(slug);
    }
  }
  if (!(await store.get('produits/' + BONBONS.slug))) {
    await store.set('produits/' + BONBONS.slug, { ...BONBONS, description: [BONBONS.extrait], sousPhotoAuto: false, creeLe: new Date().toISOString() });
    faits.push(BONBONS.slug);
  }
  await store.set('_migr/coffretsFondBlanc1', { at: new Date().toISOString(), faits });
}

/* Plateau de charcuteries et plateau de 48 mini wraps (Jean-Luc, 2026-11-30) : leurs anciennes photos sont remplacées
   par de vraies photos libres (Pexels 8963447 détourée sur fond blanc, Pexels 5112578 ; sources dans data/credits-photos.md).
   Toutes les anciennes photos de ces deux fiches sont retirées. Une seule fois. */
const VRAIES = [
  { slug: 'plateau-de-charcuteries', src: D + 'plateau-charcuteries-fond-blanc-2.webp', alt: 'Plateau de charcuteries : jambon blanc roulé, saucisson sec, olives vertes et noires' },
  { slug: 'plateau-de-48-mini-wraps', src: D + 'plateau-mini-wraps.webp', alt: 'Mini wraps roulés et garnis, posés sur une planche en bois' },
];
async function initVraiesPhotos(store) {
  if (await store.get('_migr/charcuteriesWrapsPhotos1')) return;
  for (const v of VRAIES) {
    const p = await store.get('produits/' + v.slug);
    if (p) await store.set('produits/' + v.slug, { ...p, photos: [{ src: v.src, alt: v.alt }], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/charcuteriesWrapsPhotos1', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : toutes les photos cadrées comme le coffret crudités : plateau entier, centré, avec une marge
   blanche, au format 4:3 des vignettes (rien de coupé sur la page). Fichiers « -fond-blanc-2.webp » ; les fiches qui
   pointaient vers les premières versions sont mises à jour partout. Une seule fois. */
async function initCadrage2(store) {
  if (await store.get('_migr/coffretsCadrage2')) return;
  const re = /(\/site\/c\/coffrets\/[a-z-]+)-fond-blanc\.webp/g;
  for (const parent of ['produits', 'rubriques', 'site']) {
    for (const { id, data } of await store.list(parent)) {
      const j = JSON.stringify(data || null);
      if (!re.test(j)) continue;
      re.lastIndex = 0;
      await store.set(parent + '/' + id, JSON.parse(j.replace(re, '$1-fond-blanc-2.webp')));
    }
  }
  /* Jean-Luc : le « Plateau de bonbons » s'appelle « Coffret de bonbons pour 10 à 12 personnes » */
  const b = await store.get('produits/' + BONBONS.slug);
  if (b && b.titre === 'Plateau de bonbons') {
    await store.set('produits/' + BONBONS.slug, { ...b, titre: BONBONS.titre, unite: 'coffret', minimumTexte: BONBONS.minimumTexte,
      extrait: BONBONS_EXTRAIT, description: [BONBONS_EXTRAIT], sousPhoto: BONBONS.sousPhoto,
      photos: (b.photos || []).map((x, i) => i === 0 ? { ...x, alt: BONBONS_ALT } : x), seoTitre: undefined, seoDescription: undefined, seoAuto: undefined,
      updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/coffretsCadrage2', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30, 23 h) : la petite assiette ne fait pas « plateau pour 8 à 10 personnes ». Photo remplacée par un
   grand plat de saucisson et de chorizo en tranches qui remplit toute l'image (Pexels 20856316, recadrée). Une seule fois. */
async function initCharcuteries3(store) {
  if (await store.get('_migr/charcuteries3')) return;
  const p = await store.get('produits/plateau-de-charcuteries');
  if (p) await store.set('produits/plateau-de-charcuteries', { ...p, photos: [{ src: D + 'plateau-charcuteries-3.webp', alt: 'Grand plat de charcuteries tranchées : saucisson et chorizo au romarin' }], updatedAt: new Date().toISOString() });
  await store.set('_migr/charcuteries3', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01) : le coffret de bonbons pour 10 à 12 personnes passe à 79 € TTC le coffret, et la fiche dit
   qu'il contient 3 kg de bonbons (accroche + première ligne de la description sous le prix). Une seule fois ; les
   textes retouchés au back-office sont gardés, on ajoute seulement la mention des 3 kg s'il ne l'ont pas. */
async function initBonbons79(store) {
  if (await store.get('_migr/bonbons79')) return;
  const b = await store.get('produits/' + BONBONS.slug);
  if (b) {
    const a3kg = t => /3\s*kg/i.test(String(t || ''));
    const extrait = a3kg(b.extrait) ? b.extrait
      : String(b.extrait || '').trim() === BONBONS_EXTRAIT.replace(' 3 kg de bonbons, pour', ' Pour') || !b.extrait ? BONBONS_EXTRAIT
      : String(b.extrait).trim().replace(/\.?$/, '.') + ' 3 kg de bonbons.';
    let sousPhoto = b.sousPhoto;
    const sp = Array.isArray(sousPhoto) ? sousPhoto.join('\n') : String(sousPhoto || '');
    if (!a3kg(sp)) sousPhoto = Array.isArray(sousPhoto) ? [BONBONS_LIGNE_3KG, '', ...sousPhoto] : (sp ? BONBONS_LIGNE_3KG + '\n\n' + sp : [BONBONS_LIGNE_3KG]);
    const desc = Array.isArray(b.description) ? b.description : [];
    const description = desc.some(a3kg) ? desc : desc.length ? [extrait, ...desc.slice(1)] : [extrait];
    await store.set('produits/' + BONBONS.slug, { ...b, prixCents: 7900, prixTexte: '79,00 € TTC', unite: b.unite || 'coffret',
      extrait, description, sousPhoto, seoTitre: undefined, seoDescription: undefined, seoAuto: undefined,
      updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/bonbons79', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01) : sa propre photo (grand plateau kraft de charcuteries, fromages, olives, cornichons, tomates
   cerises et abricots secs, avec leurs étiquettes) devient la photo principale. L'ancienne photo est gardée derrière,
   dans la galerie de la fiche. Une seule fois. */
const CHARCUTERIES4 = { src: D + 'plateau-charcuteries-4.webp', alt: 'Grand plateau kraft de charcuteries : jambon cru, bresaola, rosettes, filet de porc, comté, olives et cornichons' };
async function initCharcuteries4(store) {
  if (await store.get('_migr/charcuteries4')) return;
  const p = await store.get('produits/plateau-de-charcuteries');
  if (p) {
    const autres = (p.photos || []).filter(x => x && x.src && x.src !== CHARCUTERIES4.src);
    await store.set('produits/plateau-de-charcuteries', { ...p, photos: [CHARCUTERIES4, ...autres], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/charcuteries4', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01, 22 h 19) : la même photo, retouchée par lui sans les petits drapeaux, remplace la version à
   drapeaux (même recadrage). L'ancienne photo reste derrière dans la galerie. Une seule fois. */
const CHARCUTERIES5 = { src: D + 'plateau-charcuteries-5.webp', alt: CHARCUTERIES4.alt };
async function initCharcuteries5(store) {
  if (await store.get('_migr/charcuteries5')) return;
  const p = await store.get('produits/plateau-de-charcuteries');
  if (p) {
    const autres = (p.photos || []).filter(x => x && x.src && x.src !== CHARCUTERIES4.src && x.src !== CHARCUTERIES5.src);
    await store.set('produits/plateau-de-charcuteries', { ...p, photos: [CHARCUTERIES5, ...autres], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/charcuteries5', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01, 22 h 26) : sa photo (grand plat laqué de nigiris, tamagos, makis et californias) devient la photo
   principale du « Grand plateau de sushis en assortiment » (75 pièces, aussi dans Coffrets & plateaux). L'ancienne
   photo reste derrière dans la galerie. Une seule fois. */
const SUSHIS75 = { slug: 'plateau-japonais-75-pieces', src: '/site/sushis/grand-plateau-75-jl.webp', alt: 'Grand plateau de sushis : nigiris saumon, thon, crevette, tamago, makis et californias' };
async function initSushis75(store) {
  if (await store.get('_migr/sushis75Photo1')) return;
  const p = await store.get('produits/' + SUSHIS75.slug);
  if (p) {
    const autres = (p.photos || []).filter(x => x && x.src && x.src !== SUSHIS75.src);
    await store.set('produits/' + SUSHIS75.slug, { ...p, photos: [{ src: SUSHIS75.src, alt: SUSHIS75.alt }, ...autres], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/sushis75Photo1', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-10) : le « Plateau de fromages » des plateaux à partager n'est pas le coffret de fromages (qui reste
   dans les coffrets, avec sa photo). C'est un plateau de 5 fromages AOP, environ 150 g de chacun (750 g), pour 8 à 10
   personnes : vendu 58 € TTC, acheté 30 € TTC (coutCents stocké TTC comme au back-office). Photo fournie par Jean-Luc,
   étiquettes des fromages retirées. Allergène : lait. Le coffret de bonbons quitte la rubrique Coffrets et plateaux
   (seulement dans les douceurs). Une seule fois. */
const FROMAGES = {
  slug: 'plateau-de-fromages',
  photo: { src: D + 'plateau-fromages-aop.webp', alt: 'Plateau de cinq fromages AOP sur ardoise : Comté, Saint-Nectaire fermier, Brie de Meaux, Selles-sur-Cher et Roquefort' },
  extrait: 'Cinq grands fromages AOP : Comté 20 mois, Saint-Nectaire fermier, Brie de Meaux, Selles-sur-Cher et Roquefort. Environ 750 g, pour 8 à 10 personnes.',
  sousPhoto: ['Un plateau de cinq fromages de caractère, environ **150 g de chacun** (750 g en tout) :', '',
    '- **Comté AOP**, affiné 20 mois',
    '- **Saint-Nectaire fermier AOP**',
    '- **Brie de Meaux AOP**',
    '- **Selles-sur-Cher AOP**, fromage de chèvre cendré',
    '- **Roquefort AOP**', '',
    'Pour 8 à 10 personnes. Fromages au lait cru : déconseillés aux femmes enceintes et aux jeunes enfants.'],
};
async function initFromagesAop(store) {
  if (await store.get('_migr/fromagesAop1')) return;
  const p = await store.get('produits/' + FROMAGES.slug);
  if (p) {
    await store.set('produits/' + FROMAGES.slug, { ...p, titre: 'Plateau de fromages', unite: 'plateau', min: 1,
      prixCents: 5800, prixTexte: '58,00 € TTC', prixAffiche: null, coutCents: 3000, minimumTexte: 'Pour 8 à 10 personnes',
      extrait: FROMAGES.extrait, description: [FROMAGES.extrait], sousPhoto: FROMAGES.sousPhoto, sousPhotoAuto: false,
      photos: [FROMAGES.photo], allergenes: ['Lait'], allergenesAuto: false, sansAllergene: false,
      seoTitre: undefined, seoDescription: undefined, seoAuto: undefined, updatedAt: new Date().toISOString() });
  }
  const c = await store.get('produits/coffret-fromages-de-nos-regions');
  if (c && c.unite !== 'coffret') await store.set('produits/coffret-fromages-de-nos-regions', { ...c, unite: 'coffret', updatedAt: new Date().toISOString() });
  const b = await store.get('produits/' + BONBONS.slug);
  if (b) {
    const autres = (b.autresRubriques || []).filter(r => r !== 'coffrets-plateaux');
    const maj = { ...b, autresRubriques: autres, updatedAt: new Date().toISOString() };
    if (b.rubrique === 'coffrets-plateaux') maj.rubrique = 'douceurs';
    await store.set('produits/' + BONBONS.slug, maj);
  }
  await store.set('_migr/fromagesAop1', { at: new Date().toISOString() });
}

module.exports = { initCoffretsFondBlanc, initVraiesPhotos, initCadrage2, initCharcuteries3, initCharcuteries4, initCharcuteries5, initSushis75, initBonbons79, initFromagesAop, FROMAGES, SUSHIS75, CHARCUTERIES4, CHARCUTERIES5, COFFRETS, BONBONS };
