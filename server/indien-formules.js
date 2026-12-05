'use strict';
/* 2 nouveaux buffets indiens complémentaires (Jean-Luc, 2026-12-05, « même chose que pour l'antillais et le chinois ») :
   - Apéro Bollywood, 15,90 € TTC / pers. : cocktail dînatoire de 10 pièces (samoussas, beignets, bouchées tikka, gulab jamun),
     en dessous des 2 formules en ligne.
   - Nuit des Maharajas, 42,90 € TTC / pers. : le grand buffet de fête au-dessus : assiette tandoori, 2 plats nobles au choix
     (korma, madras, poisson, crevettes), riz au safran, cheese naan et 2 desserts.
   Minimum 10 personnes (règle des buffets). Prix d'achat posé selon la règle de marge du buffet indien (pas de pourcentage écrit
   ici, dépôt public). Fournisseur jamais nommé. Photos déjà sur le site (indien-menus, plateaux-repas/himalaya-hd), en tête :
   samoussas et tikka sur ardoise (apéro) et table de currys, riz et naans (grand buffet).
   Créés une fois (_migr/indienFormules1) ; tout reste modifiable dans Catalogue > Saveurs du monde > Buffet indien. */

const MIN = 10;
const I = '/site/c/indien-menus/', H = '/site/c/plateaux-repas/himalaya-hd/';

const opt = (id, label, photos = []) => ({ id, label, supCents: 0, coutCents: null, min: null, supDevis: false, photos });
const compris = (id, titre, items) => ({ id, titre, max: null, exact: false, facultatif: false, compris: true, options: items.map((l, i) => opt(id + (i + 1), l)) });
const parPers = (id, titre, singulier, options, extra = {}) => ({
  id, titre, singulier, max: options.length, exact: false, parPersonne: null, minParVariete: 5, uniteQuantite: null, aide: null,
  facultatif: false, variantes: null, mode: 'quantites', horsPortee: true, resume: null, supDevis: false, options, ...extra,
});

const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const REGLES = { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: true, notePrix: null };
const SERVICE = { note: null, apres: 'Le personnel de service et le pack traiteur ne sont pas compris et sont à prévoir en supplément.', items: [], titre: 'Pour votre réception', paragraphes: [] };
const BEIGNETS = [
  opt('oignon-bhajia', 'Oignon bhajia : beignet d’oignon à la farine de pois chiches', [I + 'oignon-bhajia-sans-logo-20261106.webp.webp']),
  opt('begnan-pakora', 'Begnan pakora : beignet d’aubergine à la farine de pois chiches', [I + 'begnan-pakora-sans-logo-20261106.webp.webp']),
  opt('mix-pakora', 'Mix pakora : beignet de légumes', [I + 'mix-pakora.webp.webp']),
];

const FORMULES = [
  {
    slug: 'buffet-indien-apero-bollywood', titre: 'Apéro Bollywood — 10 pièces cocktail par personne', prixCents: 1590, coutCents: 875, ordre: 130,
    extrait: 'Le cocktail dînatoire de l’Inde : 10 pièces par personne, samoussas au poulet et aux légumes, beignets bhajia et pakora, bouchées de poulet tikka et gulab jamun, livrées en plateaux prêts à poser.',
    photos: [[H + 'samossas-tikka-ardoise.webp', 'Samoussas et poulet tikka servis sur ardoise'], [I + 'samossas-legumes.webp.webp', 'Samoussas aux légumes'], [I + 'oignon-bhajia-sans-logo-20261106.webp.webp', 'Oignon bhajia'], [I + 'chicken-tandoori.webp.webp', 'Poulet tandoori'], [I + 'gulab-jamun-sans-logo-20261106.webp.webp', 'Gulab jamun']],
    groupes: [
      compris('c', 'Compris dans la formule (par personne)', ['2 samoussas aux légumes', '2 samoussas au poulet', '2 bouchées de poulet tikka', '1 gulab jamun', 'Sauce yaourt à la menthe et chutney']),
      parPers('beignets', 'Vos beignets', 'beignet', BEIGNETS, { parPieces: true, parPersonne: 3, uniteQuantite: 'pièces', aide: '3 beignets par personne, à répartir entre les recettes choisies, 5 beignets minimum pour chaque recette choisie.' }),
    ],
    sections: [
      { note: '10 pièces par personne, livrées en plateaux prêts à poser.', apres: 'Livré avec sauce yaourt à la menthe et chutney.', items: ['2 samoussas aux légumes', '2 samoussas au poulet', '3 beignets (oignon bhajia, begnan pakora ou mix pakora)', '2 bouchées de poulet tikka', '1 gulab jamun'], titre: 'Vos 10 pièces', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Pot d’entreprise, afterwork, soirée Bollywood ou apéritif de mariage : un cocktail parfumé à déguster debout, varié et facile à servir.'] },
    ],
    infos: ['- **Les 10 pièces** : 2 samoussas aux légumes, 2 samoussas au poulet, 3 beignets, 2 bouchées de poulet tikka et 1 gulab jamun.', '- **Au choix** : la recette des beignets (oignon bhajia, begnan pakora, mix pakora).'],
    allergenes: ['Gluten', 'Lait', 'Moutarde'],
  },
  {
    slug: 'buffet-indien-nuit-des-maharajas', titre: 'Nuit des Maharajas — Assiette tandoori, plats nobles et desserts', prixCents: 4290, coutCents: 2360, ordre: 210,
    extrait: 'Le grand buffet des fêtes : assiette tandoori (poulet tandoori, agneau tikka, samoussa), puis 2 plats nobles au choix sans supplément (korma, madras, poisson tikka malai, crevettes), riz au safran, cheese naan, gulab jamun et malaï à la rose.',
    photos: [[H + 'curries-riz-naan.webp', 'Buffet indien : currys, riz et naans'], [H + 'thali-curries-naan.webp', 'Currys indiens servis avec riz et naan'], [I + 'agneau-tikka.webp.webp', 'Agneau tikka'], [I + 'agneau-shahi-korma-sans-logo-20261106.webp.webp', 'Agneau shahi korma'], [I + 'malai.webp.webp', 'Malaï à la rose']],
    groupes: [
      compris('e', 'L’assiette tandoori (par personne)', ['1 pilon de poulet tandoori', '2 morceaux d’agneau tikka', '1 samoussa au poulet', 'Sauce yaourt à la menthe']),
      parPers('plats', 'Vos plats', 'plat', [
        opt('chicken-shahi-korma', 'Chicken shahi korma : poulet, crème, noix de cajou, pistaches et amandes', [I + 'chicken-shahi-korma.webp.webp']),
        opt('chicken-tikka-massala', 'Chicken tikka massala : poulet grillé, sauce tomate aux épices douces', [I + 'chicken-tikka-massala.webp.webp']),
        opt('agneau-shahi-korma', 'Agneau shahi korma : crème, noix de cajou et pistaches', [I + 'agneau-shahi-korma-sans-logo-20261106.webp.webp']),
        opt('agneau-madras', 'Agneau madras : sauce relevée', [I + 'agneau-madras.webp.webp']),
        opt('fish-tikka-malai', 'Fish tikka malai : poisson, ail, gingembre, coriandre et cardamome', [I + 'fish-tikka-malai.webp.webp']),
        opt('crevettes-massala', 'Crevettes massala : sauce tomate et poivrons', [I + 'crevettes-massala.webp.webp']),
        opt('prawn-madras', 'Prawn madras : crevettes en sauce très piquante', [I + 'prawn-madras.webp.webp']),
      ], { max: 2, aide: '2 plats au choix au maximum, 1 plat par personne, sans supplément.', horsPortee: false }),
      compris('a', 'Accompagnements et desserts (par personne)', ['Riz au safran', '1 cheese naan', '1 gulab jamun', '1 malaï (flan indien à la rose)']),
    ],
    sections: [
      { note: 'Par personne.', apres: 'Servie avec une sauce yaourt à la menthe.', items: ['1 pilon de poulet tandoori', '2 morceaux d’agneau tikka', '1 samoussa au poulet'], titre: 'L’assiette tandoori', paragraphes: [] },
      { note: '2 plats au choix au maximum, sur la base d’un plat par personne, sans supplément.', apres: null, items: ['Chicken shahi korma', 'Chicken tikka massala', 'Agneau shahi korma', 'Agneau madras', 'Fish tikka malai', 'Crevettes massala', 'Prawn madras'], titre: 'Les plats nobles', paragraphes: [] },
      { note: null, apres: null, items: ['Riz au safran', 'Cheese naan'], titre: 'Les accompagnements', paragraphes: [] },
      { note: null, apres: null, items: ['Gulab jamun', 'Malaï, flan indien à la rose'], titre: 'Les desserts', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Mariage, Diwali, grand anniversaire ou soirée de gala : les grands plats de la cuisine indienne pour une réception qui marque les esprits.'] },
    ],
    infos: ['- **L’assiette tandoori** : 1 pilon de poulet tandoori, 2 morceaux d’agneau tikka et 1 samoussa au poulet par personne.', '- **Plats** : 2 au choix parmi chicken shahi korma, chicken tikka massala, agneau shahi korma, agneau madras, fish tikka malai, crevettes massala et prawn madras, sans supplément.', '- **Accompagnements et desserts** : riz au safran, cheese naan, gulab jamun et malaï à la rose.'],
    allergenes: ['Gluten', 'Crustacés', 'Poissons', 'Lait', 'Fruits à coque', 'Moutarde'],
  },
];

const sousPhoto = f => [f.extrait, '', '**CE QUI EST COMPRIS**', ...f.infos, '', '**INFOS CLÉS**', `- **Tarif** : ${eur(f.prixCents)} TTC par personne, ${MIN} personnes minimum.`, '- **En option** : personnel de service, pack traiteur (vaisselle et serviettes) et livraison.'];

const fiche = (f, now) => ({
  id: f.slug, slug: f.slug, rubrique: 'saveurs-du-monde', autresRubriques: [], sous: 'buffet-indien', autresSous: [], rangement: 'buffets',
  titre: f.titre, prixCents: f.prixCents, coutCents: f.coutCents, prixTexte: null, unite: 'personne', min: MIN, minimumTexte: `Minimum : ${MIN} personnes`,
  extrait: f.extrait, description: [f.extrait], sousPhoto: sousPhoto(f), sousPhotoAuto: false,
  seoTitre: '', seoDescription: '',
  photos: f.photos.map(([src, alt]) => ({ src, alt })), photoBuffet: f.photos[0][0], video: null, sansVideo: true,
  groupes: f.groupes, variantes: [], sections: f.sections, details: [], propositions: [],
  regles: { ...REGLES }, ordre: f.ordre, statut: 'visible', maison: true, tva: 10,
  allergenes: f.allergenes, allergenesAuto: false, regime: '', aCompleter: false, creeLe: now, createdAt: now, updatedAt: now,
});

async function creerFormulesIndiennes(store) {
  if (await store.get('_migr/indienFormules1')) return false;
  const now = new Date().toISOString();
  const SEO = require('./seo');
  for (const f of FORMULES) {
    if (await store.get('produits/' + f.slug)) continue;
    const p = fiche(f, now);
    SEO.remplirProduit(p, { extraitsCommuns: new Set() });
    await store.set('produits/' + f.slug, p);
  }
  await store.set('_migr/indienFormules1', { at: now });
  return true;
}

/* Noms des 2 buffets indiens déjà en ligne (Jean-Luc, 2026-12-05, « change-moi les noms ») : « Voyage à Bombay » (entrée + plat
   ou plat + dessert) et « Délices de Delhi » (entrée + plat + dessert) ; la formule reste écrite dessous, plus petit. Adresses gardées.
   Textes Google automatiques refaits avec le nouveau nom (un texte tapé à la main n'est pas touché). Une fois (_migr/indienNoms1). */
const NOMS = [['buffet-indien-entree-plat-ou-plat-dessert', 'Voyage à Bombay — Entrée + plat ou plat + dessert'], ['buffet-indien-entree-plat-dessert', 'Délices de Delhi — Entrée + plat + dessert']];
async function renommerBuffetsIndiens(store) {
  if (await store.get('_migr/indienNoms1')) return false;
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
  await store.set('_migr/indienNoms1', { at: now, noms: NOMS });
  return true;
}

module.exports = { creerFormulesIndiennes, renommerBuffetsIndiens, NOMS, FORMULES, MIN };
