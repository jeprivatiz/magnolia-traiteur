'use strict';
/* 2 nouveaux buffets chinois complémentaires (Jean-Luc, 2026-12-05, « comme pour l'antillais ») :
   - Apéro dim sum, 15,40 € TTC / pers. : cocktail dînatoire de 10 pièces (vapeur, frit, brochette, douceur coco), en dessous des 2 formules en ligne.
   - Palais de Jade, 34,50 € TTC / pers. : le grand buffet de fête au-dessus : entrées raffinées aux crevettes, 2 plats nobles au choix
     (canard laqué, Saint-Jacques, lotte…), riz cantonais et nouilles sautées, trio de desserts.
   Minimum 10 personnes (règle des buffets). Prix d'achat posé selon la règle de marge du buffet chinois (pas de pourcentage écrit ici,
   dépôt public). Fournisseur jamais nommé. Photos déjà sur le site (dossiers chinois-*), en tête : paniers vapeur (apéro) et canard laqué (pour ne pas répéter les chafing dishes des 2 autres buffets).
   Créés une fois (_migr/chinoisFormules1) ; tout reste modifiable dans Catalogue > Saveurs du monde > Buffet chinois. */

const MIN = 10;
const M = '/site/c/chinois-menus/', C = '/site/c/chinois-carte/';

const opt = (id, label, photos = []) => ({ id, label, supCents: 0, coutCents: null, min: null, supDevis: false, photos });
const compris = (id, titre, items) => ({ id, titre, max: null, exact: false, facultatif: false, compris: true, options: items.map((l, i) => opt(id + (i + 1), l)) });
const parPers = (id, titre, singulier, options, extra = {}) => ({
  id, titre, singulier, max: options.length, exact: false, parPersonne: null, minParVariete: 1, uniteQuantite: null, aide: null,
  facultatif: false, variantes: null, mode: 'quantites', horsPortee: true, resume: null, supDevis: false, options, ...extra,
});

const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const REGLES = { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: true, notePrix: null };
const SERVICE = { note: null, apres: 'Le personnel de service et le pack traiteur ne sont pas compris et sont à prévoir en supplément.', items: [], titre: 'Pour votre réception', paragraphes: [] };
const BROCHETTES = [opt('brochette-citronnelle', 'Brochette poulet à la citronnelle', [M + 'brochettes-citronnelle.webp.webp']), opt('brochette-yakitori', 'Brochette poulet yakitori', [M + 'brochettes-yakitori.webp.webp']), opt('brochette-boeuf-fromage', 'Brochette bœuf fromage', [M + 'brochettes-boeuf-fromage.webp.webp'])];

const FORMULES = [
  {
    slug: 'buffet-chinois-apero-dim-sum', titre: 'Apéro dim sum — 10 pièces cocktail par personne', prixCents: 1540, coutCents: 842, ordre: 24,
    extrait: 'Le cocktail dînatoire de l’Asie : 10 pièces par personne, nems, bouchées vapeur, hacao, crevette tempura, brochette et perle coco, livrées en plateaux prêts à poser.',
    photos: [[M + 'apero-dim-sum-paniers-bambou.webp', 'Paniers vapeur en bambou garnis de dim sum variés'], [C + 'assortiment-de-bouchees-vapeur.webp', 'Paniers vapeur garnis de bouchées et de hacao'], [M + 'nems-poulet.webp.webp', 'Nems au poulet'], [M + 'ha-kao.webp.webp', 'Hacao aux crevettes'], [C + 'crevettes-tempura.webp', 'Crevettes tempura'], [M + 'brochettes-yakitori.webp.webp', 'Brochettes yakitori']],
    groupes: [
      compris('c', 'Compris dans la formule (par personne)', ['2 nems au poulet', '2 bouchées vapeur aux crevettes', '2 hacao aux crevettes', '1 bouchée au porc', '1 crevette tempura', '1 perle coco', 'Salade, menthe et sauce pour les nems']),
      parPers('brochettes', 'Votre brochette', 'brochette', BROCHETTES, { aide: '1 brochette par personne, à répartir entre les recettes choisies.' }),
    ],
    sections: [
      { note: '10 pièces par personne, livrées en plateaux prêts à poser.', apres: 'Livré avec salade, menthe et sauce pour les nems.', items: ['2 nems au poulet', '2 bouchées vapeur aux crevettes', '2 hacao aux crevettes', '1 bouchée au porc', '1 crevette tempura', '1 brochette (citronnelle, yakitori ou bœuf fromage)', '1 perle coco'], titre: 'Vos 10 pièces', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Pot d’entreprise, afterwork, vernissage ou apéritif de mariage : un cocktail à déguster debout, varié et facile à servir.'] },
    ],
    infos: ['- **Les 10 pièces** : 2 nems au poulet, 2 bouchées vapeur aux crevettes, 2 hacao aux crevettes, 1 bouchée au porc, 1 crevette tempura, 1 brochette et 1 perle coco.', '- **Au choix** : la recette des brochettes.'],
    allergenes: ['Gluten', 'Crustacés', 'Œufs', 'Soja', 'Sésame', 'Lait'],
  },
  {
    slug: 'buffet-chinois-palais-de-jade', titre: 'Palais de Jade — Entrées raffinées, plats nobles et desserts', prixCents: 3450, coutCents: 1893, ordre: 135,
    extrait: 'Le grand buffet des fêtes : bouchées et hacao aux crevettes, crevettes tempura et toasts, puis canard laqué, Saint-Jacques ou lotte sans supplément, riz cantonais ou nouilles sautées, perles coco et litchis.',
    photos: [[M + 'canard-laque.webp.webp', 'Canard laqué'], [M + 'buffet-chafing-3.webp', 'Buffet asiatique : plusieurs plats chauds en chafing dishes'], [C + 'saint-jacques-aux-legumes.webp', 'Saint-Jacques aux légumes'], [C + 'assortiment-de-bouchees-vapeur.webp', 'Bouchées vapeur'], [M + 'mochi.webp.webp', 'Mochis']],
    groupes: [
      compris('e', 'Les entrées (par personne)', ['2 bouchées vapeur aux crevettes', '2 hacao aux crevettes', '1 crevette tempura', '1 toast aux crevettes']),
      parPers('plats', 'Vos plats', 'plat', [
        opt('canard-laque', 'Canard laqué', [M + 'canard-laque.webp.webp']),
        opt('porc-laque', 'Porc laqué', [C + 'porc-laque.webp']),
        opt('saint-jacques-legumes', 'Saint-Jacques aux légumes', [C + 'saint-jacques-aux-legumes.webp']),
        opt('lotte-piquante', 'Lotte à la sauce piquante pékinoise', [C + 'lotte-a-la-sauce-piquante-pekinoise.webp']),
        opt('crevettes-ail', 'Crevettes à l’ail', [M + 'crevettes-ail.webp.webp']),
        opt('grosses-crevettes-sel-poivre', 'Grosses crevettes au sel et au poivre', [C + 'grosses-crevettes-au-sel-et-au-poivre.webp']),
      ], { max: 2, aide: '2 plats au choix au maximum, 1 plat par personne, sans supplément.', horsPortee: false }),
      { id: 'accompagnements', titre: 'Votre accompagnement', singulier: 'accompagnement', max: 1, exact: true, facultatif: false, radio: true, mode: null, options: [opt('riz-cantonais', 'Riz cantonais', [M + 'riz-cantonais-sans-logo-20261106.webp.webp']), opt('nouilles-legumes', 'Nouilles sautées aux légumes', [M + 'nouilles-legumes-sans-logo-20261106.webp.webp'])] },
      compris('d', 'Les desserts (par personne)', ['1 perle coco', 'Litchis au sirop']),
    ],
    sections: [
      { note: '6 pièces par personne.', apres: null, items: ['2 bouchées vapeur aux crevettes', '2 hacao aux crevettes', '1 crevette tempura', '1 toast aux crevettes'], titre: 'Les entrées', paragraphes: [] },
      { note: '2 plats au choix au maximum, sur la base d’un plat par personne, sans supplément.', apres: null, items: ['Canard laqué', 'Porc laqué', 'Saint-Jacques aux légumes', 'Lotte à la sauce piquante pékinoise', 'Crevettes à l’ail', 'Grosses crevettes au sel et au poivre'], titre: 'Les plats nobles', paragraphes: [] },
      { note: '1 accompagnement au choix.', apres: null, items: ['Riz cantonais', 'Nouilles sautées aux légumes'], titre: 'L’accompagnement', paragraphes: [] },
      { note: null, apres: null, items: ['Perle coco', 'Litchis au sirop'], titre: 'Les desserts', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Mariage, Nouvel An chinois, grand anniversaire ou soirée de gala : les plats de fête de la cuisine chinoise pour une réception qui marque les esprits.'] },
    ],
    infos: ['- **Entrées** : 2 bouchées vapeur aux crevettes, 2 hacao aux crevettes, 1 crevette tempura et 1 toast aux crevettes par personne.', '- **Plats** : 2 au choix parmi canard laqué, porc laqué, Saint-Jacques aux légumes, lotte à la sauce piquante pékinoise, crevettes à l’ail et grosses crevettes au sel et au poivre, sans supplément.', '- **Accompagnement** : riz cantonais ou nouilles sautées aux légumes, au choix.', '- **Desserts** : perle coco et litchis au sirop.'],
    allergenes: ['Gluten', 'Crustacés', 'Mollusques', 'Poissons', 'Œufs', 'Soja', 'Sésame', 'Lait'],
  },
];

const sousPhoto = f => [f.extrait, '', '**CE QUI EST COMPRIS**', ...f.infos, '', '**INFOS CLÉS**', `- **Tarif** : ${eur(f.prixCents)} TTC par personne, ${MIN} personnes minimum.`, '- **En option** : personnel de service, pack traiteur (vaisselle et serviettes) et livraison.'];

const fiche = (f, now) => ({
  id: f.slug, slug: f.slug, rubrique: 'saveurs-du-monde', autresRubriques: [], sous: 'buffet-chinois', autresSous: [], rangement: 'buffets',
  titre: f.titre, prixCents: f.prixCents, coutCents: f.coutCents, prixTexte: null, unite: 'personne', min: MIN, minimumTexte: `Minimum : ${MIN} personnes`,
  extrait: f.extrait, description: [f.extrait], sousPhoto: sousPhoto(f), sousPhotoAuto: false,
  seoTitre: '', seoDescription: '',
  photos: f.photos.map(([src, alt]) => ({ src, alt })), photoBuffet: f.photos[0][0], video: null, sansVideo: true,
  groupes: f.groupes, variantes: [], sections: f.sections, details: [], propositions: [],
  regles: { ...REGLES }, ordre: f.ordre, statut: 'visible', maison: true, tva: 10,
  allergenes: f.allergenes, allergenesAuto: false, regime: '', aCompleter: false, creeLe: now, createdAt: now, updatedAt: now,
});

async function creerFormulesChinoises(store) {
  if (await store.get('_migr/chinoisFormules1')) return false;
  const now = new Date().toISOString();
  const SEO = require('./seo');
  for (const f of FORMULES) {
    if (await store.get('produits/' + f.slug)) continue;
    const p = fiche(f, now);
    SEO.remplirProduit(p, { extraitsCommuns: new Set() });
    await store.set('produits/' + f.slug, p);
  }
  await store.set('_migr/chinoisFormules1', { at: now });
  return true;
}

/* Noms des 2 buffets chinois déjà en ligne (Jean-Luc, 2026-12-05, choisis sur la proposition) : « Balade à Canton » (entrées + plat)
   et « Banquet impérial » (entrées + plat + dessert) ; la formule reste écrite dessous, plus petit. Adresses gardées.
   Textes Google automatiques refaits avec le nouveau nom (un texte tapé à la main n'est pas touché). Une fois (_migr/chinoisNoms1). */
const NOMS = [['buffet-chinois-entrees-plat', 'Balade à Canton — Entrées + plat'], ['buffet-chinois-entrees-plat-dessert', 'Banquet impérial — Entrées + plat + dessert']];
async function renommerBuffetsChinois(store) {
  if (await store.get('_migr/chinoisNoms1')) return false;
  const SEO = require('./seo'), now = new Date().toISOString();
  for (const [slug, titre] of NOMS) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    const q = { ...p, titre, updatedAt: now };
    const a = p.seoAuto || {};
    const tAuto = !p.seoTitre || p.seoTitre === a.titre, dAuto = !p.seoDescription || p.seoDescription === a.description;
    if (tAuto) q.seoTitre = ''; if (dAuto) q.seoDescription = '';
    if (tAuto || dAuto) { delete q.seoAuto; SEO.remplirProduit(q, { extraitsCommuns: new Set() }); }
    await store.set('produits/' + slug, q);
  }
  await store.set('_migr/chinoisNoms1', { at: now, noms: NOMS });
  return true;
}

/* Marge des 2 nouveaux buffets (Jean-Luc, 2026-12-05) : prix revus d'après le prix d'achat des produits mis dedans.
   Apéro dim sum : 13,90 → 15,90 € (achat des 10 pièces ≈ 8,75 € par personne). Palais de Jade : 34,90 € gardé, mais 1 accompagnement
   au choix (au lieu de riz + nouilles), desserts = perle coco + litchis (mochi retiré), lotte piquante pékinoise (la lotte aigre-douce
   n'est plus en ligne) → achat ≈ 19,25 € par personne avec le plat le plus cher. Fiche réécrite seulement si son prix n'a pas été
   changé à la main. Une fois (_migr/chinoisFormules2). */
async function margesFormulesChinoises(store) {
  if (await store.get('_migr/chinoisFormules2')) return false;
  const now = new Date().toISOString(), AVANT = { 'buffet-chinois-apero-dim-sum': 1390, 'buffet-chinois-palais-de-jade': 3490 };
  for (const f of FORMULES) {
    const p = await store.get('produits/' + f.slug); if (!p || p.prixCents !== AVANT[f.slug]) continue;
    const n = fiche(f, now);
    await store.set('produits/' + f.slug, { ...p, prixCents: n.prixCents, coutCents: n.coutCents, extrait: n.extrait, description: n.description, sousPhoto: n.sousPhoto, groupes: n.groupes, sections: n.sections, updatedAt: now });
  }
  await store.set('_migr/chinoisFormules2', { at: now });
  return true;
}

/* Perles coco (Jean-Luc, 2026-12-05) : desserts à l'unité du Buffet chinois, vendues à la portion, 3,50 € TTC la portion,
   achat 1,50 € (TTC, comme les autres prix d'achat chinois), minimum 5 portions. La fiche existante est reprise (pas de doublon),
   remise visible dans les desserts ; textes Google automatiques refaits. Une fois (_migr/perlesCoco1). */
async function perlesCoco(store) {
  if (await store.get('_migr/perlesCoco1')) return false;
  const SEO = require('./seo'), now = new Date().toISOString();
  const p = await store.get('produits/perles-coco-chinois');
  if (p) {
    const q = { ...p, prixCents: 350, coutCents: 150, prixTexte: null, unite: 'portion', min: 5, minimumTexte: 'Minimum : 5 portions', statut: 'visible', rangement: 'desserts', sous: 'buffet-chinois', updatedAt: now };
    const a = p.seoAuto || {};
    const tAuto = !p.seoTitre || p.seoTitre === a.titre, dAuto = !p.seoDescription || p.seoDescription === a.description;
    if (tAuto) q.seoTitre = ''; if (dAuto) q.seoDescription = '';
    if (tAuto || dAuto) { delete q.seoAuto; SEO.remplirProduit(q, { extraitsCommuns: new Set() }); }
    await store.set('produits/perles-coco-chinois', q);
  }
  await store.set('_migr/perlesCoco1', { at: now, trouve: !!p });
  return true;
}

/* … et les textes de la fiche (« à la pièce, dès 5 unités », écrits avant) disent maintenant « à la portion, dès 5 portions ». Une fois. */
async function perlesCocoTextes(store) {
  if (await store.get('_migr/perlesCoco2')) return false;
  const p = await store.get('produits/perles-coco-chinois');
  if (p) {
    const t = v => typeof v === 'string' ? v.replace(/à la pièce/g, 'à la portion').replace(/(dès|à partir de|minimum)\s+5\s+(unités|pièces)/gi, '$1 5 portions').replace(/la pièce/g, 'la portion').replace(/(^|[^\d,])(1|1,00|1,50) €/g, '$13,50 €')
      : Array.isArray(v) ? v.map(t) : v;
    await store.set('produits/perles-coco-chinois', { ...p, extrait: t(p.extrait), description: t(p.description), sousPhoto: t(p.sousPhoto), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/perlesCoco2', { at: new Date().toISOString() });
  return true;
}

/* Perles coco (Jean-Luc, 2026-12-05) : 1 portion = 3 perles, 80 à 90 g (affiché après le prix) ; se commandent dès 1 portion
   (fabriquées par un restaurant partenaire, plus de minimum de 5). Textes « dès 5 portions » corrigés. Une fois (_migr/perlesCoco3). */
async function perlesCocoPortion(store) {
  if (await store.get('_migr/perlesCoco3')) return false;
  const p = await store.get('produits/perles-coco-chinois');
  if (p) {
    const t = v => typeof v === 'string' ? v.replace(/,?\s*(dès|à partir de)\s+5\s+portions/gi, '').replace(/,\s*5 portions minimum/gi, '').replace(/5 portions minimum/gi, '1 portion minimum')
      : Array.isArray(v) ? v.map(t) : v;
    await store.set('produits/perles-coco-chinois', { ...p, min: 1, minimumTexte: null, contenuPortion: '3 perles, 80 à 90 g', extrait: t(p.extrait), description: t(p.description), sousPhoto: t(p.sousPhoto), seoDescription: t(p.seoDescription), seoAuto: p.seoAuto ? { ...p.seoAuto, description: t(p.seoAuto.description) } : p.seoAuto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/perlesCoco3', { at: new Date().toISOString() });
  return true;
}

/* Prix des 2 buffets refaits avec les perles coco à 1,50 € d'achat la portion de 3 (Jean-Luc, 2026-12-05, « modifie le prix des buffets
   en conséquence ») : 1 perle par personne = 0,50 € d'achat. Apéro dim sum : achat ≈ 8,42 € → 15,40 € ; Palais de Jade : achat ≈ 18,93 €
   avec le plat le plus cher → 34,50 € (45 % de marge, arrondi aux 10 c du dessus). Seulement si le prix n'a pas été changé à la main.
   Une fois (_migr/chinoisFormules3). */
async function prixFormulesPerles(store) {
  if (await store.get('_migr/chinoisFormules3')) return false;
  const now = new Date().toISOString(), AVANT = { 'buffet-chinois-apero-dim-sum': 1590, 'buffet-chinois-palais-de-jade': 3490 };
  for (const f of FORMULES) {
    const p = await store.get('produits/' + f.slug); if (!p || p.prixCents !== AVANT[f.slug]) continue;
    await store.set('produits/' + f.slug, { ...p, prixCents: f.prixCents, coutCents: f.coutCents, sousPhoto: fiche(f, now).sousPhoto, updatedAt: now });
  }
  await store.set('_migr/chinoisFormules3', { at: now });
  return true;
}

/* Nouvelle photo en tête de l'Apéro dim sum (Jean-Luc, 2026-12-10) : sa photo des nombreux paniers vapeur en bambou garnis
   remplace la vignette « Nos buffets » ; les autres photos restent dans la galerie, après. Une fois (_migr/aperoDimSumPhoto1). */
const PHOTO_APERO = { src: M + 'apero-dim-sum-paniers-bambou.webp', alt: 'Paniers vapeur en bambou garnis de dim sum variés' };
async function aperoDimSumPhoto(store) {
  if (await store.get('_migr/aperoDimSumPhoto1')) return false;
  const now = new Date().toISOString(), p = await store.get('produits/buffet-chinois-apero-dim-sum');
  if (p) await store.set('produits/buffet-chinois-apero-dim-sum', { ...p, photos: [PHOTO_APERO, ...(p.photos || []).filter(ph => ph?.src && ph.src !== PHOTO_APERO.src)], photoBuffet: PHOTO_APERO.src, updatedAt: now });
  await store.set('_migr/aperoDimSumPhoto1', { at: now, trouve: !!p });
  return true;
}

module.exports = { aperoDimSumPhoto, PHOTO_APERO, prixFormulesPerles, creerFormulesChinoises, margesFormulesChinoises, perlesCoco, perlesCocoTextes, perlesCocoPortion, renommerBuffetsChinois, NOMS, FORMULES, MIN };
