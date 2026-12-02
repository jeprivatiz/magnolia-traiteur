'use strict';
/* Spécialités népalaises (Jean-Luc, 2026-12-02) : nouvelle spécialité dans Saveurs du monde, à côté du Buffet indien.
   Les plats népalais de la carte du fournisseur indien (même fournisseur, jamais affiché) quittent le Buffet indien
   et passent ici, avec leur adresse, leurs photos à nous et leur historique. Les desserts indiens restent dans
   le Buffet indien et s'affichent aussi ici (champ autresSous).
   Prix (même règle que le Buffet indien, PR #709) : C = prix de la carte TTC ; achat TTC = C × 0,85 (−15 % négociés) ;
   marge de 45 % du prix de vente (Jean-Luc, 2026-12-02) : vente HT = achat HT ÷ 0,55 ; vente TTC arrondie aux 10 centimes du dessus. Minimum 5 portions.
   Photos : vraies photos déjà dans le site (momos du plateau népalais, nouilles sautées, thali, agneau et riz,
   poulet sauté aux poivrons) ; une photo choisie à la main dans le back-office n'est jamais remplacée. Une fois. */

const SLUG = 'specialites-nepalaises';
const SOUS = {
  slug: SLUG, nom: 'Spécialités népalaises', pays: 'Népal', photo: '/site/c/plateaux-repas/nepalais/momos-vapeur.webp', video: '',
  statut: 'visible', parSections: true, titresSections: {}, bandeauPhoto: '/site/pays/nepal.jpg', bandeauVideo: '',
  titrePage: 'Spécialités népalaises',
  chapo: 'Momos vapeur, chow chow, daal bhaat et agneau bhutuwa : la cuisine du Népal pour vos réceptions, livrée prête à servir.',
  seoTitre: 'Traiteur népalais, momos et chow chow | Magnolia Traiteur',
  seoDescription: 'Momos, chow chow, daal bhaat, bhutuwa et chicken chilli : les spécialités népalaises à l’unité pour vos réceptions. Livraison 7 j/7.',
  introTitre: 'Le Népal, une cuisine de montagne à partager',
  introTexte: 'Au Népal, on reçoit avec des momos : de petits raviolis à la viande cuits à la vapeur, que l’on trempe dans une sauce tomate relevée. Viennent ensuite le daal bhaat, le plat de tous les jours fait de lentilles, de riz et de légumes, l’agneau bhutuwa, les côtelettes grillées à l’ail et au gingembre, et les chow chow, ces nouilles sautées aux épices népalaises.\nUne cuisine parfumée et généreuse, plus douce qu’on ne le croit, à mélanger sans hésiter avec nos plats indiens pour un grand buffet.',
  introPosee: true,
};
const P = {
  momos: '/site/c/plateaux-repas/nepalais/momos-vapeur.webp',
  nouillesLegumes: '/site/c/chinois-menus/nouilles-legumes-sans-logo-20261106.webp.webp',
  nouillesViande: '/site/c/chinois-carte/nouilles-sautees-a-la-viande-poulet-ou-boeuf.webp',
  nouillesCrevettes: '/site/c/chinois-carte/nouilles-sautees-aux-crevettes.webp',
  thali: '/site/c/plateaux-repas/himalaya-hd/thali-curries-naan.webp',
  curries: '/site/c/plateaux-repas/himalaya-hd/curries-riz-naan.webp',
  agneauRiz: '/site/c/plateaux-repas/himalaya-hd/biryani-agneau.webp',
  pouletPoivrons: '/site/c/chinois-carte/poulet-frit-du-chef-a-la-sichuanaise-epice.webp',
  pouletEpice: '/site/c/chinois-carte/poulet-saute-epice.webp',
};
/* [adresse de la fiche (celle du Buffet indien, gardée), section, nom, prix carte TTC en euros, phrase, photo à nous ou null] */
const CARTE = [
  ['soupe-de-tomates-nepalaise-tamatar-ko-indien', 'entrees', 'Tamatar ko soupe', 7, 'Soupe de tomates fraîches, assortiment d’épices et d’herbes, parfumée aux feuilles de coriandre.', null],
  ['chicken-65-indien', 'entrees', 'Chicken 65', 7, 'Poulet mariné au gingembre, à l’ail et aux épices, puis frit : croustillant et relevé.', P.pouletEpice],
  ['momos-indien', 'entrees', 'Momos', 10, 'Raviolis népalais à la viande, cuits à la vapeur, avec leur sauce tomate relevée.', P.momos],
  ['cotelettes-d-agneau-nepalaises-indien', 'plats', 'Côtelettes d’agneau népalaises', 21, 'Côtes d’agneau marinées à l’ail et au gingembre, puis grillées ; servies avec de la salade.', null],
  ['bhutuwa-indien', 'plats', 'Bhutuwa', 19, 'Agneau sauté à la façon népalaise, servi avec du riz basmati.', P.agneauRiz],
  ['chicken-chilli-indien', 'plats', 'Chicken chilli', 18, 'Poulet sauté avec des oignons et des poivrons, moyennement épicé, servi avec du riz basmati.', P.pouletPoivrons],
  ['daal-bhaat-tarkari-indien', 'plats', 'Daal bhaat tarkari', 17, 'Le plat préféré des Népalais, végétarien : lentilles, riz et légumes aux épices.', P.thali],
  ['daal-bhaat-mashu-indien', 'plats', 'Daal bhaat mashu', 20, 'Le plat préféré des Népalais, avec la viande de votre choix (à préciser dans votre demande), servi avec du riz.', P.curries],
  ['chow-chow-vegetarien-indien', 'plats', 'Chow chow végétarien', 14, 'Nouilles sautées avec des légumes frais, aux épices.', P.nouillesLegumes],
  ['chow-chow-au-poulet-indien', 'plats', 'Chow chow au poulet', 16, 'Nouilles sautées avec du poulet aux épices népalaises.', P.nouillesViande],
  ['chow-chow-a-l-agneau-indien', 'plats', 'Chow chow à l’agneau', 18, 'Nouilles sautées avec de l’agneau aux épices népalaises.', P.nouillesViande],
  ['chow-chow-aux-crevettes-indien', 'plats', 'Chow chow aux crevettes', 18, 'Nouilles sautées avec des crevettes aux épices népalaises.', P.nouillesCrevettes],
  ['chow-chow-royal-indien', 'plats', 'Chow chow royal', 20, 'Nouilles sautées avec crevettes, agneau, poulet et gambas.', P.nouillesCrevettes],
];
/* photos d'attente posées en 2026-11-22 sur la carte indienne (photos de buffets indiens de nos clients) : remplaçables */
const ATTENTE = /\/site\/c\/indien-menus\/(menu-client-\d|plat-seul-client-\d)\.webp\.webp$/;

/* prix de vente TTC et prix d'achat TTC (centimes) depuis le prix carte TTC (euros) */
function prixNepalais(carteEuros) {
  const achatTtc = carteEuros * 100 * 0.85;
  const venteTtc = Math.round(achatTtc / 1.1 / 0.55 * 1.1);
  return { prixCents: Math.ceil(venteTtc / 10) * 10, coutCents: Math.round(achatTtc) };
}

/* Jean-Luc (2026-12-02) : en haut de la page, un monument du Népal (stupa de Boudhanath, Pexels 11974400, voir
   data/credits-photos.md) au lieu des momos et de leur petit bol de sauce rouge. Seulement si le bandeau est encore celui
   d'origine. Une fois. */
async function bandeauNepal(store) {
  if (await store.get('_migr/nepalaisBandeau')) return;
  const R = await store.get('rubriques/saveurs-du-monde');
  if (R && (R.sous || []).some(x => x.slug === SLUG && /momos-vapeur/.test(x.bandeauPhoto || ''))) {
    await store.set('rubriques/saveurs-du-monde', { ...R, sous: R.sous.map(x => x.slug === SLUG && /momos-vapeur/.test(x.bandeauPhoto || '') ? { ...x, bandeauPhoto: '/site/pays/nepal.jpg' } : x) });
  }
  await store.set('_migr/nepalaisBandeau', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : plus de minimum de 5 par plat népalais (1 portion suffit), mais une commande minimum de 150 € TTC,
   affichée dès le haut de la page, sur chaque fiche et dans la sélection (bloquée en dessous). Plateau népalais : livré dès
   150 € de commande au lieu de 100 €. Une fois. */
const MIN_NEPALAIS = 15000;
async function minimumNepalais(store) {
  if (await store.get('_migr/nepalaisMin150')) return;
  for (const [slug] of CARTE) {
    const p = await store.get('produits/' + slug);
    if (p && p.sous === SLUG) await store.set('produits/' + slug, { ...p, min: 1, minimumTexte: null, minCommandeSpeCents: MIN_NEPALAIS, minCommandeSpeNom: 'les spécialités népalaises', updatedAt: new Date().toISOString() });
  }
  const pl = await store.get('produits/plateau-repas-saveurs-de-katmandou');
  if (pl && !(pl.minCommandeCents > MIN_NEPALAIS)) await store.set('produits/plateau-repas-saveurs-de-katmandou', { ...pl, min: 1, minCommandeCents: MIN_NEPALAIS, updatedAt: new Date().toISOString() });
  await store.set('_migr/nepalaisMin150', { at: new Date().toISOString() });
}

async function initNepalais(store, opts = {}) {
  await initNepalais1(store, opts);
  await bandeauNepal(store);
  await minimumNepalais(store);
}
async function initNepalais1(store, { log = console } = {}) {
  if (await store.get('_migr/nepalais1')) return;
  const R = await store.get('rubriques/saveurs-du-monde');
  if (!R) return;
  /* 1. la spécialité, juste après le Buffet indien */
  let sous = [...(R.sous || [])];
  if (!sous.some(x => x.slug === SLUG)) {
    const i = sous.findIndex(x => x.slug === 'buffet-indien');
    sous.splice(i < 0 ? sous.length : i + 1, 0, { ...SOUS });
    sous = sous.map((x, k) => ({ ...x, ordre: k }));
    await store.set('rubriques/saveurs-du-monde', { ...R, sous });
  }
  /* 2. les plats népalais quittent le Buffet indien */
  const now = new Date().toISOString();
  const tous = (await store.list('produits')).map(d => d.data).filter(Boolean);
  const modele = tous.find(p => p.slug === 'momos-indien') || {};
  let ordre = Math.max(0, ...tous.map(p => p.ordre || 0)) + 1, n = 0;
  for (const [slug, rangement, titre, carte, phrase, photo] of CARTE) {
    const avant = await store.get('produits/' + slug);
    const p = avant || { ...modele, id: slug, slug, createdAt: now, ordre: ordre++, description: [], groupes: [], variantes: [], sections: [], details: [], allergenes: [], allergenesAuto: false };
    const prix = prixNepalais(carte);
    const next = {
      ...p, rubrique: 'saveurs-du-monde', sous: SLUG, autresSous: (p.autresSous || []).filter(s => s !== 'buffet-indien' && s !== SLUG),
      rangement, titre, extrait: phrase, ...prix, prixTexte: null, unite: 'portion', min: 5, statut: p.statut === 'masque' && avant ? p.statut : 'visible',
      tva: 10, aCompleter: false, updatedAt: now,
    };
    const premiere = p.photos?.[0]?.src || '';
    if (photo && (!premiere || p.photoAmbiance || ATTENTE.test(premiere))) {
      next.photos = [{ src: photo, alt: titre }]; next.photoAmbiance = false;
    }
    /* textes Google automatiques (« traiteur indien ») : vidés pour être réécrits ; un texte tapé à la main est gardé */
    if (p.seoAuto && p.seoTitre === p.seoAuto.titre) { delete next.seoTitre; delete next.seoDescription; delete next.seoAuto; }
    if (p.sousPhotoAuto) { next.sousPhoto = ''; next.sousPhotoAuto = false; }
    await store.set('produits/' + slug, next);
    n++;
  }
  /* 3. les desserts indiens s'affichent aussi dans les spécialités népalaises */
  let nd = 0;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.sous !== 'buffet-indien' || p.statut === 'masque' || (p.groupes || []).length) continue;
    if (!/^desserts?$/.test(p.rangement || '')) continue;
    if ((p.autresSous || []).includes(SLUG)) continue;
    await store.set('produits/' + id, { ...p, autresSous: [...(p.autresSous || []), SLUG], updatedAt: now });
    nd++;
  }
  await store.set('_migr/nepalais1', { at: now, plats: n, desserts: nd });
  log.log?.(`[demarrage] Spécialités népalaises : ${n} plats (sortis du Buffet indien), ${nd} desserts indiens aussi affichés`);
}

module.exports = { initNepalais, prixNepalais, SLUG, CARTE };
