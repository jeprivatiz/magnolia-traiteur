'use strict';
/* Page Buffet africain en gamme de 4 buffets (Jean-Luc, 2026-12-07 : « même chose que sur l'italien… un buffet pas très cher,
   un buffet à prix moyen, un buffet cher et un buffet excellence… on a déjà des plats qui sont déjà référencés »).
   - Le buffet existant (entrée + plat ou plat + dessert, 24,20 €) est renommé « Soleil de Dakar » ; prix,
     choix et photos inchangés.
   - 3 nouveaux buffets composés UNIQUEMENT avec les plats africains déjà au catalogue de la page :
     Maquis d'Abidjan (petit prix), Festin de Douala (haut de gamme), Le Grand Baobab (Excellence).
   - Minimum 10 personnes ; pas de minimum de 5 par choix (règle des buffets africains, server/buffets-choix-libres.js) :
     le client répartit librement ses plats entre les choix.
   - Photos de tête = vrais buffets africains (Pexels, sources dans data/credits-photos-africain-buffets.md), jamais une pièce
     à l'unité ; les photos des plats suivent dans la galerie.
   Prix d'achat : JAMAIS écrit ici (dépôt public). Il est calculé au démarrage à partir des prix d'achat déjà saisis sur les
   fiches à l'unité qui composent chaque buffet (quantité servie dans le buffet × prix d'achat de la fiche ; pour un choix, le
   plat le plus cher). S'il manque un prix d'achat sur une de ces fiches, le buffet reste sans prix d'achat : à importer via
   Back-office > Prix d'achat (#/achats) avec le tableau remis à Jean-Luc.
   Créé une fois (_migr/africainBuffets1) ; tout reste modifiable dans Catalogue > Saveurs du monde > Buffet africain. */

const SOUS = 'buffet-africain', MIN = 10;
const MIGR = '_migr/africainBuffets1';
const P = '/site/c/africain-buffets/', A = '/site/c/africain-produits/', B = '/site/c/africain-boutique/';

/* existant renommé */
const DAKAR = 'buffet-africain-entree-plat-ou-plat-dessert';
const DAKAR_TITRE = 'Soleil de Dakar — Entrée + plat ou plat + dessert';

const opt = (id, label, photos = []) => ({ id, label, supCents: 0, coutCents: null, min: null, supDevis: false, photos });
const compris = (id, titre, items) => ({ id, titre, max: null, exact: false, facultatif: false, compris: true, options: items.map((l, i) => opt(id + (i + 1), l)) });
/* une part par personne, répartie librement entre les choix (pas de minimum de 5 par choix sur les buffets africains) */
const parPers = (id, titre, singulier, options, extra = {}) => ({
  id, titre, singulier, max: options.length, exact: false, parPersonne: null, minParVariete: 1, uniteQuantite: null, aide: null,
  facultatif: false, variantes: null, mode: 'quantites', horsPortee: false, resume: null, supDevis: false, options, ...extra,
});
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const REGLES = { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: true, notePrix: null };
const SERVICE = { note: null, apres: 'Le personnel de service et le pack traiteur ne sont pas compris et sont à prévoir en supplément.', items: [], titre: 'Pour votre réception', paragraphes: [] };

/* Plats déjà au catalogue : [id de l'option, libellé, photo, fiche à l'unité correspondante] */
const PLATS = {
  thiebou: ['thiebou-dien', 'Thiebou dien : poisson, légumes et riz à la sauce tomate', A + 'thiebou-dien.webp.webp', 'thiebou-dien-300-g'],
  yassa: ['yassa', 'Poulet yassa : oignons confits, poulet braisé et citron', A + 'yassa-sans-logo-20261106.webp.webp', 'poulet-yassa-300-g'],
  mijote: ['mijote-de-poulet', 'Mijoté de poulet aux légumes et bananes plantains frites', A + 'mijote-de-poulet-aux-legumes-et-bananes-plantains-frites-sans-logo-20261106.webp.webp', 'mijotes-de-poulet-aux-legumes-et-bananes-frits-300-g'],
  mafe: ['mafe', 'Mafé : bœuf et légumes à la sauce arachide', A + 'mafe-sans-logo-20261106.webp.webp', 'mafe-300-g'],
  kedjenou: ['kedjenou', 'Kédjénou de poulet : poulet mijoté dans son jus', A + 'kedjenou-sans-logo-20261106.webp.webp', 'kedjenou-de-poulet-300-g'],
  ndole: ['ndole', 'Ndolé au poulet : feuilles de ndolé mijotées', A + 'ndole.webp.webp', 'ndole-poulet-300-g'],
  saka: ['saka-saka', 'Saka saka : feuilles de manioc et pulpe de palme', A + 'saka-saka-sans-logo-20261106.webp.webp', 'saka-saka-300-g'],
  pepe: ['pepe-soupe', 'Pépé soupe : tilapia, aubergine et gombo', A + 'pepe-soupe.webp.webp', 'pepe-soupe-300-g'],
  curry: ['curry-d-agneau', 'Curry d’agneau', B + 'colombo-de-cabri-1.webp.webp', 'curry-d-agneau-300-g'],
};
const ACCS = {
  riz: ['riz-blanc', 'Riz blanc', A + 'riz-blanc-sans-logo-20261106.webp.webp', 'riz-blanc'],
  rizLeg: ['riz-aux-legumes', 'Riz aux légumes', B + 'riz-aux-legumes-1.webp.webp', 'riz-aux-legumes'],
  alloco: ['alloco', 'Alloco : bananes plantains frites', A + 'alloco.webp.webp', 'alloco-300g-pers'],
  attieke: ['attieke', 'Attiéké : semoule de manioc', A + 'attieke-sans-logo-20261106.webp.webp', 'attieke'],
  foutou: ['foutou', 'Foutou : écrasé de banane ou d’igname', A + 'foutou.webp.webp', 'foutou-300g-pers'],
  placali: ['placali', 'Placali : purée de manioc', A + 'placali-sans-logo-20261106.webp.webp', 'placali-300g-pers'],
  ablo: ['ablo', 'Ablo : galette de riz et de maïs légèrement sucrée', A + 'ablo-sans-logo-20261106.webp.webp', 'ablo-200g-pers'],
  gratin: ['gratin-de-bananes-plantain', 'Gratin de bananes plantains', B + 'gratin-de-bananes-plantin-250g-la-part-1.webp.webp', 'gratin-de-bananes-plantin'],
};
const DESSERTS = {
  fruits: ['salade-de-fruits-exotiques', 'Salade de fruits exotiques', B + 'salade-de-fruits-exotiques-2-1.webp.webp', 'salade-de-fruits-exotiques-africain'],
  ananas: ['gateau-a-l-ananas', 'Gâteau à l’ananas fait maison (1 part)', B + 'gateau-a-lananas-fait-maison-1.webp.webp', 'gateau-a-l-ananas-fait-maison-gateau-de-10-parts'],
};
const o = ([id, label, photo]) => opt(id, label, [photo]);

/* Quantité servie par personne, en part de la fiche à l'unité (les plats à l'unité sont des portions de 300 g ;
   accompagnements à l'unité = une portion pleine) : sert seulement à calculer le prix d'achat depuis les fiches. */
const PLAT_200 = 2 / 3, PLAT_250 = 5 / 6, DEMI = 1 / 2, PART_GATEAU = 1 / 10;

const FORMULES = [
  {
    slug: 'buffet-africain-maquis-d-abidjan', titre: 'Maquis d’Abidjan — Plat + accompagnement + dessert', prixCents: 1890, rang: -0.5,
    extrait: 'Le buffet africain convivial et généreux, comme dans les maquis d’Abidjan : un plat mijoté au choix, riz, alloco ou attiéké, et des puff-puff pour finir.',
    photos: [[P + 'buffet-maquis-alloco-brochettes.webp', 'Buffet africain : alloco et brochettes dans des chauffe-plats'], [PLATS.yassa[2], 'Poulet yassa'], [PLATS.thiebou[2], 'Thiebou dien'], [ACCS.alloco[2], 'Alloco'], [B + 'desserts-puff-puff.webp.webp', 'Puff-puff']],
    groupes: [
      parPers('plats', 'Votre plat', 'plat', [PLATS.thiebou, PLATS.yassa, PLATS.mijote, PLATS.mafe].map(o), { aide: '1 plat de 200 g par personne, à répartir librement entre les plats choisis.' }),
      parPers('accompagnements', 'Votre accompagnement', 'accompagnement', [ACCS.riz, ACCS.alloco, ACCS.attieke].map(o), { aide: '1 accompagnement par personne, à répartir librement.' }),
      compris('dessert', 'Le dessert (par personne)', ['2 puff-puff (beignets africains)']),
    ],
    cout: [
      { choix: [PLATS.thiebou, PLATS.yassa, PLATS.mijote, PLATS.mafe], part: PLAT_200 },
      { choix: [ACCS.riz, ACCS.alloco, ACCS.attieke], part: DEMI },
      { fiche: 'puff-puff', part: 2 },
    ],
    sections: [
      { note: '1 plat de 200 g par personne, à répartir librement entre les plats choisis.', apres: null, items: ['Thiebou dien', 'Poulet yassa', 'Mijoté de poulet aux légumes et bananes plantains frites', 'Mafé'], titre: 'Le plat', paragraphes: [] },
      { note: '1 accompagnement par personne.', apres: null, items: ['Riz blanc', 'Alloco', 'Attiéké'], titre: 'L’accompagnement', paragraphes: [] },
      { note: null, apres: null, items: ['2 puff-puff par personne'], titre: 'Le dessert', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Anniversaire, baptême, repas d’équipe ou fête entre amis : un buffet africain simple, copieux et plein de saveurs, à petit prix.'] },
    ],
    infos: ['- **Plat** : thiebou dien, poulet yassa, mijoté de poulet ou mafé, 200 g par personne.', '- **Accompagnement** : riz blanc, alloco ou attiéké.', '- **Dessert** : 2 puff-puff par personne.'],
    allergenes: ['Gluten', 'Poissons', 'Arachides', 'Céleri', 'Moutarde'],
  },
  {
    slug: 'buffet-africain-festin-de-douala', titre: 'Festin de Douala — Entrées + 2 plats au choix + dessert', prixCents: 3490, rang: 0.3,
    extrait: 'Le grand buffet africain des fêtes : accras, pastels et toasts de plantain à l’avocat et aux crevettes, deux plats mijotés au choix (ndolé, mafé, kédjénou, yassa…), alloco, attiéké ou foutou, et un dessert.',
    photos: [[P + 'buffet-festin-invites.webp', 'Invités qui se servent à un buffet africain'], [P + 'buffet-festin-riz-brochettes-poisson.webp', 'Riz jollof, brochettes de poulet et poisson braisé'], [PLATS.ndole[2], 'Ndolé'], [PLATS.mafe[2], 'Mafé'], [B + 'pastels-viande-vrais.webp', 'Pastels'], [DESSERTS.ananas[2], 'Gâteau à l’ananas']],
    groupes: [
      compris('entrees', 'Les entrées (par personne)', ['2 accras de morue', '1 pastel à la viande', '1 pastel au poisson', '1 toast de plantain à l’avocat et aux crevettes']),
      parPers('plats', 'Vos 2 plats', 'plat', [PLATS.ndole, PLATS.mafe, PLATS.kedjenou, PLATS.yassa, PLATS.saka, PLATS.thiebou, PLATS.pepe].map(o), { max: 2, aide: '2 plats au choix au maximum, 1 plat de 250 g par personne au total.' }),
      parPers('accompagnements', 'Vos accompagnements', 'accompagnement', [ACCS.alloco, ACCS.attieke, ACCS.foutou, ACCS.rizLeg, ACCS.gratin].map(o), { max: 2, aide: '2 accompagnements au choix au maximum, 1 par personne au total.' }),
      parPers('desserts', 'Votre dessert', 'dessert', [DESSERTS.fruits, DESSERTS.ananas].map(o), { aide: '1 dessert par personne, à répartir librement.' }),
    ],
    cout: [
      { fiche: 'acras-de-morue', part: 2 }, { fiche: 'pastel-de-viande', part: 1 }, { fiche: 'pastel-de-poisson', part: 1 }, { fiche: 'toasts-a-l-avocat-et-aux-crevettes', part: 1 },
      { choix: [PLATS.ndole, PLATS.mafe, PLATS.kedjenou, PLATS.yassa, PLATS.saka, PLATS.thiebou, PLATS.pepe], part: PLAT_250 },
      { choix: [ACCS.alloco, ACCS.attieke, ACCS.foutou, ACCS.rizLeg, ACCS.gratin], part: DEMI },
      { choix: [DESSERTS.fruits, [, , , DESSERTS.ananas[3], PART_GATEAU]], part: 1 },
    ],
    sections: [
      { note: null, apres: null, items: ['2 accras de morue', '1 pastel à la viande', '1 pastel au poisson', '1 toast de plantain à l’avocat et aux crevettes'], titre: 'Les entrées', paragraphes: [] },
      { note: '2 plats au choix au maximum, 1 plat de 250 g par personne au total.', apres: null, items: ['Ndolé', 'Mafé', 'Kédjénou de poulet', 'Poulet yassa', 'Saka saka', 'Thiebou dien', 'Pépé soupe'], titre: 'Les plats', paragraphes: [] },
      { note: '2 au choix au maximum.', apres: null, items: ['Alloco', 'Attiéké', 'Foutou', 'Riz aux légumes', 'Gratin de bananes plantains'], titre: 'Les accompagnements', paragraphes: [] },
      { note: '1 dessert par personne.', apres: null, items: ['Salade de fruits exotiques', 'Gâteau à l’ananas fait maison'], titre: 'Le dessert', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Mariage, grand anniversaire, fête de famille ou soirée d’entreprise : la générosité d’une grande tablée africaine.'] },
    ],
    infos: ['- **Entrées** : 2 accras de morue, 2 pastels (viande et poisson) et 1 toast de plantain à l’avocat et aux crevettes par personne.', '- **Plats** : 2 au choix parmi ndolé, mafé, kédjénou, yassa, saka saka, thiebou dien et pépé soupe.', '- **Accompagnements** : alloco, attiéké, foutou, riz aux légumes ou gratin de bananes plantains.', '- **Dessert** : salade de fruits exotiques ou gâteau à l’ananas.'],
    allergenes: ['Gluten', 'Crustacés', 'Œufs', 'Poissons', 'Arachides', 'Lait', 'Céleri', 'Moutarde'],
  },
  {
    slug: 'buffet-africain-le-grand-baobab', titre: 'Le Grand Baobab — Excellence', prixCents: 4690, rang: 0.6,
    extrait: 'Notre buffet africain d’exception : avocat aux crevettes, toasts de plantain, pastels et accras, deux plats nobles au choix (curry d’agneau, kédjénou, ndolé…), deux accompagnements et trois douceurs.',
    photos: [[P + 'buffet-baobab-service.webp', 'Assiette servie à un buffet africain de réception'], [P + 'buffet-baobab-salle.webp', 'Buffet de réception dressé, chauffe-plats en ligne'], [PLATS.kedjenou[2], 'Kédjénou de poulet'], [B + 'avocat-aux-crevettes-200g-1.webp.webp', 'Avocat aux crevettes'], [B + 'toast-de-plantain-a-lavocat-et-aux-crevettes-a-lunite-1.webp.webp', 'Toasts de plantain à l’avocat et aux crevettes'], [DESSERTS.fruits[2], 'Salade de fruits exotiques']],
    groupes: [
      compris('entrees', 'Les entrées (par personne)', ['Avocat aux crevettes (200 g)', '2 toasts de plantain à l’avocat et aux crevettes', '1 pastel à la viande', '1 pastel au poisson', '2 accras de morue']),
      parPers('plats', 'Vos plats nobles', 'plat', [PLATS.curry, PLATS.kedjenou, PLATS.ndole, PLATS.mafe, PLATS.yassa, PLATS.thiebou].map(o), { max: 2, aide: '2 plats au choix au maximum, 1 plat de 250 g par personne au total, sans supplément.' }),
      parPers('accompagnements', 'Vos accompagnements', 'accompagnement', [ACCS.alloco, ACCS.attieke, ACCS.foutou, ACCS.placali, ACCS.ablo, ACCS.gratin].map(o), { max: 2, aide: '2 accompagnements au choix au maximum, 1 par personne au total.' }),
      compris('desserts', 'Les desserts (par personne)', ['Salade de fruits exotiques', '1 part de gâteau à l’ananas fait maison', '2 puff-puff']),
    ],
    cout: [
      { fiche: 'avocat-aux-crevettes-200-g', part: 1 }, { fiche: 'toasts-a-l-avocat-et-aux-crevettes', part: 2 }, { fiche: 'pastel-de-viande', part: 1 }, { fiche: 'pastel-de-poisson', part: 1 }, { fiche: 'acras-de-morue', part: 2 },
      { choix: [PLATS.curry, PLATS.kedjenou, PLATS.ndole, PLATS.mafe, PLATS.yassa, PLATS.thiebou], part: PLAT_250 },
      { choix: [ACCS.alloco, ACCS.attieke, ACCS.foutou, ACCS.placali, ACCS.ablo, ACCS.gratin], part: DEMI },
      { fiche: DESSERTS.fruits[3], part: 1 }, { fiche: DESSERTS.ananas[3], part: PART_GATEAU }, { fiche: 'puff-puff', part: 2 },
    ],
    sections: [
      { note: null, apres: null, items: ['Avocat aux crevettes (200 g)', '2 toasts de plantain à l’avocat et aux crevettes', '1 pastel à la viande', '1 pastel au poisson', '2 accras de morue'], titre: 'Les entrées', paragraphes: [] },
      { note: '2 plats au choix au maximum, 1 plat de 250 g par personne au total, sans supplément.', apres: null, items: ['Curry d’agneau', 'Kédjénou de poulet', 'Ndolé', 'Mafé', 'Poulet yassa', 'Thiebou dien'], titre: 'Les plats nobles', paragraphes: [] },
      { note: '2 au choix au maximum.', apres: null, items: ['Alloco', 'Attiéké', 'Foutou', 'Placali', 'Ablo', 'Gratin de bananes plantains'], titre: 'Les accompagnements', paragraphes: [] },
      { note: 'Trois douceurs par personne.', apres: null, items: ['Salade de fruits exotiques', 'Gâteau à l’ananas fait maison', '2 puff-puff'], titre: 'Les desserts', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Mariage, dot, soirée de gala ou grande réception : le meilleur de la cuisine africaine pour une fête qui marque les esprits.'] },
    ],
    infos: ['- **Entrées** : avocat aux crevettes, 2 toasts de plantain à l’avocat et aux crevettes, 2 pastels et 2 accras de morue par personne.', '- **Plats nobles** : 2 au choix parmi curry d’agneau, kédjénou, ndolé, mafé, poulet yassa et thiebou dien, sans supplément.', '- **Accompagnements** : 2 au choix parmi alloco, attiéké, foutou, placali, ablo et gratin de bananes plantains.', '- **Desserts** : salade de fruits exotiques, gâteau à l’ananas et 2 puff-puff.'],
    allergenes: ['Gluten', 'Crustacés', 'Œufs', 'Poissons', 'Arachides', 'Lait', 'Céleri', 'Moutarde'],
  },
];

const sousPhoto = f => [f.extrait, '', '**CE QUI EST COMPRIS**', ...f.infos, '', '**INFOS CLÉS**', `- **Tarif** : ${eur(f.prixCents)} TTC par personne, ${MIN} personnes minimum.`, '- **En option** : personnel de service, pack traiteur (vaisselle et serviettes) et livraison.'];

const ficheFormule = (f, ordre, now) => ({
  id: f.slug, slug: f.slug, rubrique: 'saveurs-du-monde', autresRubriques: [], sous: SOUS, autresSous: [], rangement: 'buffets',
  titre: f.titre, prixCents: f.prixCents, coutCents: null, prixTexte: null, unite: 'personne', min: MIN, minimumTexte: `Minimum : ${MIN} personnes`,
  extrait: f.extrait, description: [f.extrait], sousPhoto: sousPhoto(f), sousPhotoAuto: false, seoTitre: '', seoDescription: '',
  photos: f.photos.map(([src, alt]) => ({ src, alt })), photoBuffet: f.photos[0][0], video: null, sansVideo: true,
  groupes: f.groupes, variantes: [], sections: f.sections, details: [], propositions: [],
  regles: { ...REGLES }, ordre, statut: 'visible', maison: true, tva: 10,
  allergenes: f.allergenes, allergenesAuto: false, regime: '', aCompleter: false, creeLe: now, createdAt: now, updatedAt: now,
});

/* Prix d'achat d'un buffet (TTC, centimes) d'après les prix d'achat des fiches à l'unité ; null s'il en manque un.
   Pour un choix, on retient le plat le plus cher (le buffet reste rentable quel que soit le choix du client). */
function coutBuffet(f, coutDe) {
  let total = 0; const manque = [];
  for (const l of f.cout) {
    const lignes = l.fiche ? [[l.fiche, l.part]] : l.choix.map(c => [c[3], c[4] ?? l.part]);
    let max = null;
    for (const [slug, part] of lignes) {
      const c = coutDe(slug);
      if (c == null) { manque.push(slug); continue; }
      max = Math.max(max ?? 0, c * part);
    }
    if (max == null || manque.length) continue;
    total += max;
  }
  return manque.length ? { cout: null, manque: [...new Set(manque)] } : { cout: Math.round(total), manque: [] };
}

async function gammeBuffetAfricain(store, { log = console } = {}) {
  if (await store.get(MIGR)) return false;
  const now = new Date().toISOString();
  const SEO = require('./seo');
  const seo = p => { SEO.remplirProduit(p, { extraitsCommuns: new Set() }); return p; };
  /* 1. Soleil de Dakar : nouveau nom (textes Google automatiques refaits, un texte tapé à la main est gardé) */
  const tv = await store.get('produits/' + DAKAR);
  const base = Number.isFinite(tv?.ordre) ? tv.ordre : 30;
  if (tv) {
    const q = { ...tv, titre: DAKAR_TITRE, updatedAt: now };
    const a = tv.seoAuto || {};
    const tAuto = !tv.seoTitre || tv.seoTitre === a.titre, dAuto = !tv.seoDescription || tv.seoDescription === a.description;
    if (tAuto) q.seoTitre = ''; if (dAuto) q.seoDescription = '';
    if (tAuto || dAuto) { delete q.seoAuto; seo(q); }
    await store.set('produits/' + DAKAR, q);
  }
  /* 2. les 3 buffets, rangés du moins cher au plus cher autour de Soleil de Dakar, prix d'achat depuis les fiches */
  const couts = new Map((await store.list('produits')).map(d => d.data).filter(Boolean).map(p => [p.slug, Number.isFinite(p.coutCents) && p.coutCents > 0 ? p.coutCents : null]));
  const bilan = [];
  for (const f of FORMULES) {
    if (await store.get('produits/' + f.slug)) continue;
    const { cout, manque } = coutBuffet(f, s => couts.get(s) ?? null);
    await store.set('produits/' + f.slug, seo({ ...ficheFormule(f, base + f.rang, now), coutCents: cout }));
    bilan.push({ slug: f.slug, achatCalcule: cout != null, manque });
  }
  await store.set(MIGR, { at: now, buffets: bilan });
  log.log?.(`[demarrage] Buffet africain : « Soleil de Dakar » + ${bilan.length} buffets (${bilan.filter(b => b.achatCalcule).length} avec prix d'achat calculé)`);
  return true;
}

module.exports = { gammeBuffetAfricain, coutBuffet, FORMULES, DAKAR, DAKAR_TITRE, MIN, PLATS, ACCS, DESSERTS };
