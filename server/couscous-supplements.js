'use strict';
/* Suppléments des couscous (Jean-Luc, 2026-12-05) : « Pour tous les couscous, je voudrais qu'on puisse rajouter dans le panier
   toutes ces options… Ils tapent le nombre de merguez qu'ils veulent. »
   - Chaque supplément est une vraie fiche du catalogue (Couscous party, rangée dans « à l'unité »), donc dans le panier, les devis
     et la marge. Sans choix à faire : sous chaque couscous, on coche et on tape le nombre (propositions du configurateur).
   - Prix d'achat : montants TTC calculés d'après la consigne de Jean-Luc (pas de pourcentage écrit ici, dépôt public).
   - Harissa maison et sauce oignons-raisins : retirées de la liste par Jean-Luc, non créées.
   - Barquette doggy bag : barquette vide en aluminium de 500 ml, 1,50 € TTC.
   - Photos : celles du site quand elles existent, sinon Wikimedia Commons (licences libres, crédit sur la fiche,
     voir data/credits-photos.md).
   - Gris de Boulaouane : photo de la bouteille envoyée par Jean-Luc, 11,90 € TTC, achat 4 € TTC.
   - Couscous 1 viande et 2 viandes : photos envoyées par Jean-Luc, animées (vidéos en boucle) sur la page et la fiche.
   Une fois (_migr/couscousSupplements1). */

const C = '/site/c/couscous-supplements/';
const cc = (auteur, lic) => `Photo : Wikimedia Commons (${auteur}, ${lic}).`;

/* [slug, titre, prix TTC, achat TTC, unité, contenu, rangement, photo, alt, crédit, extrait] */
const SUPPLEMENTS = [
  ['merguez-grillees-maison', 'Merguez grillées maison', 290, 189, 'merguez', '', 'plats', '/site/c/couscous-formules/merguez.webp', 'Merguez grillées', cc('Guilhem Vellut', 'CC BY 2.0'),
    'Merguez maison grillées, à ajouter à votre couscous. Prix à la pièce.'],
  ['brochette-agneau-couscous', 'Brochette d’agneau', 690, 449, 'brochette', '90 à 100 g', 'plats', C + 'agneau.webp', 'Brochettes d’agneau grillées', cc('John Thompson', 'CC BY-SA 2.0'),
    'Brochette d’agneau grillée de 90 à 100 g, à ajouter à votre couscous.'],
  ['brochette-boeuf-couscous', 'Brochette de bœuf', 590, 384, 'brochette', '', 'plats', C + 'boeuf.webp', 'Brochettes de bœuf et poivrons sur le grill', '',
    'Brochette de bœuf grillée, à ajouter à votre couscous.'],
  ['brochette-poulet-marine-couscous', 'Brochette de poulet mariné', 490, 319, 'brochette', '', 'plats', '/site/c/libanais-produits/taouk.webp.webp', 'Brochettes de poulet mariné', '',
    'Brochette de poulet mariné aux épices douces, citron confit et herbes.'],
  ['souris-agneau-couscous', 'Souris d’agneau confite', 1590, 1034, 'pièce', '300 g', 'plats', '/site/c/carte-magnolia-photos/souris-dagneau-confite.webp.webp', 'Souris d’agneau confite', '',
    'Souris d’agneau de 300 g, confite longuement, fondante, à ajouter à votre couscous.'],
  ['cotelette-agneau-couscous', 'Côtelette d’agneau', 590, 384, 'côtelette', '', 'plats', C + 'cotelettes.webp', 'Côtelettes d’agneau grillées', '',
    'Côtelette d’agneau grillée, à ajouter à votre couscous.'],
  ['boulettes-boeuf-kefta-couscous', 'Boulettes de bœuf (kefta)', 690, 449, 'portion', '3 boulettes', 'plats', '/site/c/libanais-produits/kefta.webp.webp', 'Boulettes kefta', '',
    'Trois boulettes de bœuf façon kefta, à la coriandre et au cumin.'],
  ['boulettes-agneau-kefta-couscous', 'Boulettes d’agneau (kefta)', 690, 449, 'portion', '3 boulettes', 'plats', '/site/c/libanais-produits/kefta.webp.webp', 'Boulettes kefta', '',
    'Trois boulettes d’agneau façon kefta, à la coriandre et au cumin.'],
  ['brochette-gambas-couscous', 'Brochette de gambas grillées', 890, 579, 'brochette', '150 g', 'plats', C + 'gambas.webp', 'Brochettes de gambas grillées', cc('IndayLiburan', 'CC BY 4.0'),
    'Brochette de gambas grillées de 150 g, à ajouter à votre couscous.'],
  ['brochette-cabillaud-couscous', 'Brochette de pavé de cabillaud', 690, 449, 'brochette', '150 g', 'plats', '/site/c/carte-magnolia-photos/dos-de-cabillaud-sauce-citronnee.webp.webp', 'Pavé de cabillaud', '',
    'Brochette de pavé de cabillaud de 150 g, à ajouter à votre couscous.'],
  ['tfaya-couscous', 'Tfaya', 590, 384, 'barquette', '100 g', 'accompagnements', C + 'tfaya.webp', 'Couscous garni de tfaya, oignons caramélisés aux raisins', cc('Lmmima', 'CC BY-SA 4.0'),
    'La garniture sucrée-salée du couscous : oignons confits, raisins secs et cannelle. Barquette de 100 g.'],
  ['fruits-secs-torrefies-couscous', 'Fruits secs torréfiés', 690, 449, 'barquette', '200 g', 'accompagnements', C + 'fruits-secs.webp', 'Fruits secs torréfiés', cc('Sage Ross', 'CC BY-SA 3.0'),
    'Amandes et fruits secs torréfiés à parsemer sur le couscous. Barquette de 200 g.'],
  ['fruits-confits-couscous', 'Fruits confits et fruits secs', 790, 514, 'barquette', '250 g', 'accompagnements', C + 'fruits-confits.webp', 'Abricots secs', cc('Andrey Butko', 'CC BY-SA 3.0'),
    'Abricots, raisins, dattes et pruneaux pour une touche sucrée. Barquette de 250 g.'],
  ['oeufs-durs-couscous', 'Œufs durs', 500, 325, 'portion', '4 œufs', 'accompagnements', C + 'oeufs.webp', 'Œufs durs coupés en deux', cc('Ramesh NG', 'CC BY-SA 2.0'),
    'Quatre œufs durs, la garniture classique du couscous.'],
  ['bouillon-couscous', 'Bouillon supplémentaire', 490, 319, 'litre', '', 'accompagnements', C + 'bouillon.webp', 'Bouillon de légumes aux épices', cc('Guilhem Vellut', 'CC BY 2.0'),
    'Un litre de bouillon de couscous en plus, parfumé aux épices.'],
  ['salade-tomates-oignons-menthe', 'Salade tomates, oignons et menthe', 490, 319, 'portion', '', 'accompagnements', C + 'salade-tomates.webp', 'Salade fraîche de tomates', cc('Jeremy Keith', 'CC BY 2.0'),
    'Salade fraîcheur de tomates, oignons et menthe.'],
  ['salade-carottes-cumin', 'Carottes râpées au cumin et fleur d’oranger', 490, 319, 'portion', '', 'accompagnements', C + 'carottes.webp', 'Salade de carottes râpées', cc('Off-shell', 'CC BY-SA 4.0'),
    'Salade fraîcheur de carottes râpées au cumin et à la fleur d’oranger.'],
  ['salade-herbes-fraiches', 'Salade d’herbes fraîches', 490, 319, 'portion', '', 'accompagnements', '/site/c/libanais-produits/taboule.webp.webp', 'Salade d’herbes fraîches', '',
    'Salade fraîcheur aux herbes : persil, menthe, coriandre, citron.'],
  ['legumes-couscous-supplement', 'Supplément légumes', 590, 384, 'part', '300 g', 'accompagnements', '/site/v/produits/couscous-vegetarien-2.jpg', 'Légumes du couscous', '',
    'Une part de 300 g de légumes du couscous en plus : carottes, navets, courgettes, pois chiches.'],
  ['barquette-doggy-bag', 'Barquette doggy bag 500 ml', 150, 98, 'barquette', '', 'divers', C + 'barquette-2.webp', 'Barquette en aluminium avec son couvercle', '' /* photo envoyée par Jean-Luc */,
    'Il en reste ? Faites plaisir à vos invités : une barquette pour emporter.'],
];

const ALLERGENES = {
  'brochette-gambas-couscous': ['Crustacés'], 'brochette-cabillaud-couscous': ['Poissons'], 'oeufs-durs-couscous': ['Œufs'],
  'fruits-secs-torrefies-couscous': ['Fruits à coque'], 'fruits-confits-couscous': ['Sulfites'], 'bouillon-couscous': ['Céleri'],
  'legumes-couscous-supplement': ['Céleri'], 'boulettes-boeuf-kefta-couscous': ['Gluten', 'Œufs'], 'boulettes-agneau-kefta-couscous': ['Gluten', 'Œufs'],
};

const BLOCS = [
  { titre: 'Viandes et poissons en supplément', r: 'plats' },
  { titre: 'Garnitures, bouillon et salades', r: 'accompagnements' },
  { titre: 'Il en reste ? Une barquette pour emporter', r: 'divers' },
];
const COUSCOUS = ['couscous-vegetarien', 'couscous-une-viande', 'couscous-mixte', 'couscous-royal'];
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

const fiche = ([slug, titre, prixCents, coutCents, unite, contenu, rangement, src, alt, credit, extrait], i, now) => ({
  id: slug, slug, rubrique: 'saveurs-du-monde', autresRubriques: [], sous: 'couscous-party', autresSous: [], rangement,
  titre, prixCents, coutCents, prixTexte: null, unite, contenuPortion: contenu, min: 1, minimumTexte: null,
  extrait, description: [extrait], sousPhotoAuto: false,
  sousPhoto: [extrait, '', '**INFOS CLÉS**', `- **Tarif** : ${eur(prixCents)} TTC ${unite === 'litre' ? 'le litre' : `par ${unite}`}${contenu ? ` (${contenu})` : ''}.`,
    '- **Comment commander** : sous le couscous de votre choix, cochez ce supplément et tapez le nombre voulu.'],
  seoTitre: `${titre} – supplément couscous | Magnolia`.length <= 60 ? `${titre} – supplément couscous | Magnolia` : `${titre} | Magnolia`,
  seoDescription: `${titre}${contenu ? ` (${contenu})` : ''} en supplément de votre couscous livré : ${eur(prixCents)} TTC ${unite === 'litre' ? 'le litre' : `par ${unite}`}.`,
  photos: [{ src, alt }], video: null, groupes: [], variantes: [], sections: [], details: [], propositions: [],
  ...(credit ? { creditPhotos: credit } : {}),
  regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
  ordre: 186 + i / 100, statut: 'visible', maison: rangement !== 'divers', tva: rangement === 'divers' ? 20 : 10,
  allergenes: ALLERGENES[slug] || [], allergenesAuto: false, regime: '', aCompleter: false, creeLe: now, updatedAt: now,
});

async function supplementsCouscous(store) {
  if (await store.get('_migr/couscousSupplements1')) return false;
  const now = new Date().toISOString();
  for (const [i, s] of SUPPLEMENTS.entries()) if (!(await store.get('produits/' + s[0]))) await store.set('produits/' + s[0], fiche(s, i, now));
  const blocs = BLOCS.map(b => ({ titre: b.titre, slugs: SUPPLEMENTS.filter(s => s[6] === b.r).map(s => s[0]) }));
  for (const slug of COUSCOUS) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    const garde = (p.propositions || []).filter(b => !BLOCS.some(x => x.titre === b.titre));
    const vin = garde.filter(b => /accompagner votre couscous/i.test(b.titre || '')), autres = garde.filter(b => !vin.includes(b));
    /* ordre : viandes et poissons, garnitures, le vin, puis la barquette */
    const q = { ...p, propositions: [blocs[0], blocs[1], ...vin, ...autres, blocs[2]].map(b => ({ ...b, slugs: [...b.slugs] })), updatedAt: now };
    if (Array.isArray(q.sousPhoto)) q.sousPhoto = q.sousPhoto.map(l => /^- \*\*En option\*\*/.test(l) ? '- **En option** : merguez, brochettes, souris d’agneau, gambas, tfaya, fruits secs, bouillon, salades, vin rosé Gris de Boulaouane, personnel de service et livraison.' : l);
    if (slug === 'couscous-une-viande' || slug === 'couscous-mixte') {
      const f = slug === 'couscous-une-viande' ? 'couscous-1-viande' : 'couscous-2-viandes';
      const ph = { src: `/site/c/couscous-formules/${f}.webp`, alt: slug === 'couscous-une-viande' ? 'Couscous au poulet, cuisses dorées sur la semoule et les légumes' : 'Couscous au poulet et à la merguez, légumes et semoule' };
      q.photos = [ph, ...(p.photos || []).filter(x => x.src !== ph.src)];
      const v = slug === 'couscous-mixte' ? f + '-2' : f; /* 2 viandes : version fixe au léger zoom (voir videoDeuxViandes) */
      q.video = { src: `/site/v/produits/${v}.mp4`, poster: `/site/v/produits/${v}.jpg` };
    }
    await store.set('produits/' + slug, q);
  }
  const vin = await store.get('produits/gris-de-boulaouane');
  if (vin) await store.set('produits/gris-de-boulaouane', { ...vin, prixCents: 1190, coutCents: 400,
    photos: [{ src: '/site/c/cave/gris-de-boulaouane.webp', alt: 'Bouteille de Gris de Boulaouane, vin rosé du Maroc' }, ...(vin.photos || []).filter(x => !/pexels/.test(x.src || ''))],
    seoDescription: 'Gris de Boulaouane, le rosé frais du Maroc pour accompagner votre couscous : bouteille de 75 cl, 11,90 € TTC, livrée avec votre commande.', updatedAt: now });
  const r = await store.get('rubriques/saveurs-du-monde');
  if (r) await store.set('rubriques/saveurs-du-monde', { ...r, sous: (r.sous || []).map(x => x.slug === 'couscous-party'
    ? { ...x, titresSections: { ...(x.titresSections || {}), plats: 'Viandes et poissons en supplément', accompagnements: 'Garnitures, bouillon et salades', divers: 'Pour emporter' } } : x) });
  await store.set('_migr/couscousSupplements1', { at: now });
  return true;
}

/* Jean-Luc, 2026-12-05 : le Couscous 2 viandes qui tourne est « impossible à regarder ». Plus de rotation : photo fixe avec un
   zoom très léger (encore plus doux que le 1 viande). Nouveau fichier couscous-2-viandes-2.mp4. Une fois. */
async function videoDeuxViandes(store) {
  if (await store.get('_migr/couscous2ViandesFixe')) return false;
  const p = await store.get('produits/couscous-mixte');
  if (p && /couscous-2-viandes\.mp4$/.test(p.video?.src || '')) await store.set('produits/couscous-mixte', { ...p, video: { src: '/site/v/produits/couscous-2-viandes-2.mp4', poster: '/site/v/produits/couscous-2-viandes-2.jpg' }, updatedAt: new Date().toISOString() });
  await store.set('_migr/couscous2ViandesFixe', { at: new Date().toISOString() });
  return true;
}

/* Jean-Luc, 2026-12-05 : « Ça veut dire quoi ? » (crédit Wikimedia sous la photo du couscous 1 viande). Les 4 couscous ont
   maintenant leurs propres photos : les photos Wikimedia sont retirées de leurs galeries, et le crédit avec. Une fois. */
const COMMONS = /\/couscous-formules\/(poulet|agneau-merguez|agneau|merguez)\.webp$/;
async function sansCreditCouscous(store) {
  if (await store.get('_migr/couscousSansCredit')) return false;
  const now = new Date().toISOString();
  /* photos CC0 : aucune mention exigée, crédit retiré */
  for (const slug of ['brochette-boeuf-couscous', 'cotelette-agneau-couscous']) {
    const p = await store.get('produits/' + slug); if (!p || !p.creditPhotos) continue;
    const { creditPhotos, ...q } = p; await store.set('produits/' + slug, { ...q, updatedAt: now });
  }
  for (const slug of COUSCOUS) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    const photos = (p.photos || []).filter(x => !COMMONS.test(x.src || ''));
    const { creditPhotos, ...q } = p;
    await store.set('produits/' + slug, { ...q, photos: photos.length ? photos : p.photos, updatedAt: now });
  }
  await store.set('_migr/couscousSansCredit', { at: now });
  return true;
}

/* Poids par personne (Jean-Luc, 2026-12-05), affichés sur les cartes « Nos formules couscous » et sur les fiches. Une fois. */
/* rectifiés par Jean-Luc le même jour (végétarien, 1 viande, royal) : reprise _migr/couscousPoids2 */
/* 3e version (Jean-Luc, 2026-12-05) : reprise _migr/couscousPoids3 */
const POIDS = { 'couscous-vegetarien': '350 à 400 g', 'couscous-une-viande': '400 à 550 g', 'couscous-mixte': '550 à 650 g', 'couscous-royal': '650 à 800 g' };
async function poidsCouscous(store) {
  if (await store.get('_migr/couscousPoids3')) return false;
  const now = new Date().toISOString();
  for (const [slug, poids] of Object.entries(POIDS)) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    const ligne = `- **Quantité** : environ ${poids} par personne.`;
    let sp = Array.isArray(p.sousPhoto) ? p.sousPhoto.filter(l => !/^- \*\*Quantité\*\*/.test(l)) : [];
    const i = sp.findIndex(l => /^- \*\*Tarif\*\*/.test(l));
    sp = i >= 0 ? [...sp.slice(0, i + 1), ligne, ...sp.slice(i + 1)] : [...sp, ...(sp.length ? [''] : []), ligne];
    await store.set('produits/' + slug, { ...p, formule: { ...(p.formule || {}), poids }, sousPhoto: sp, sousPhotoAuto: false, updatedAt: now });
  }
  await store.set('_migr/couscousPoids1', { at: now });
  await store.set('_migr/couscousPoids2', { at: now });
  await store.set('_migr/couscousPoids3', { at: now });
  return true;
}

/* Jean-Luc, 2026-12-05 : sa photo de la barquette aluminium (avec couvercle) pour la barquette doggy bag ; plus de crédit. Une fois. */
async function photoBarquette(store) {
  if (await store.get('_migr/barquetteDoggyBag2')) return false;
  const p = await store.get('produits/barquette-doggy-bag');
  if (p) { const { creditPhotos, ...q } = p; await store.set('produits/barquette-doggy-bag', { ...q, photos: [{ src: C + 'barquette-2.webp', alt: 'Barquette en aluminium avec son couvercle' }], updatedAt: new Date().toISOString() }); }
  await store.set('_migr/barquetteDoggyBag2', { at: new Date().toISOString() });
  return true;
}

/* Jean-Luc, 2026-12-05 : bloc « Nos desserts » dans le panier des couscous, avec l'assortiment de pâtisseries orientales et les
   autres desserts orientaux déjà au catalogue, à leurs prix (brochure : pâtisseries orientales du couscous, baklawa et
   mohallabieh du buffet libanais ; plateau de fruits secs). Placé après les garnitures, avant le vin. Une fois. */
const DESSERTS = { titre: 'Nos desserts', slugs: ['plateau-de-patisseries-orientales-10-pieces', 'baklawa-pistache-et-noix-de-cajou-libanais', 'mohallabiech-pudding-libanais-saupoudre-de-pistaches-vertes-concassees-au-sirop-de-fleur-d', 'plateau-de-fruits-secs'] };
async function dessertsCouscous(store) {
  if (await store.get('_migr/couscousDesserts1')) return false;
  const now = new Date().toISOString();
  const slugs = [];
  for (const s of DESSERTS.slugs) { const x = await store.get('produits/' + s); if (x && x.statut !== 'masque' && x.prixCents > 0) slugs.push(s); }
  for (const slug of COUSCOUS) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    const props = (p.propositions || []).filter(b => b.titre !== DESSERTS.titre);
    const i = props.findIndex(b => /^Garnitures/i.test(b.titre || ''));
    const bloc = { titre: DESSERTS.titre, slugs: [...slugs] };
    const propositions = i >= 0 ? [...props.slice(0, i + 1), bloc, ...props.slice(i + 1)] : [...props, bloc];
    await store.set('produits/' + slug, { ...p, propositions, updatedAt: now });
  }
  await store.set('_migr/couscousDesserts1', { at: now });
  return true;
}

module.exports = { supplementsCouscous, videoDeuxViandes, sansCreditCouscous, poidsCouscous, photoBarquette, dessertsCouscous, SUPPLEMENTS };
