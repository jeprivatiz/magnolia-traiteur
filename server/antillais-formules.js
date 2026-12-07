'use strict';
/* 3 nouveaux buffets antillais (Jean-Luc, 2026-12-05) : proposés puis gardés tels quels (« Je garde les 3 »).
   - Buffet apéro créole : cocktail dînatoire en plateaux. Jean-Luc (2026-12-05) : samoussas = 1 au poulet + 1 aux légumes, sans toast
     avocat-crevettes ni boudin à la crevette → 9 pièces par personne, prix ramené de 12,90 € à 10,90 € TTC (sous la valeur à la carte).
   - Buffet boucané, 21,90 € TTC / pers. : accras, mini bokit, cuisse de poulet boucané ou grillée, 1 accompagnement, salade de fruits exotiques.
   - Buffet créole prestige, 39,90 € TTC / pers. : crabe farci, boudin au crabe, accras ; 2 plats nobles au choix sans supplément ;
     gratins de christophines et de patates douces ; blanc-manger coco ; animation sorbet coco proposée en option.
   Minimum 10 personnes (règle des buffets). Rangés dans « Nos buffets » de la page Buffet antillais, du moins cher au plus cher
   autour des 2 formules déjà en ligne. Prix d'achat : montants TTC donnés d'après la consigne de Jean-Luc (pas de pourcentage écrit ici,
   dépôt public). Photos : les siennes (dossiers antilles-*), une photo de buffet ou de plateau en tête, jamais une pièce à l'unité.
   Créés une fois (_migr/antillaisFormules1) ; tout reste modifiable dans Catalogue > Saveurs du monde > Buffet antillais. */

const MIN = 10;
const S = '/site/c/antilles-site/', M = '/site/c/antilles-menus/', U = '/site/c/antilles-unit/';

const opt = (id, label, photos = []) => ({ id, label, supCents: 0, coutCents: null, min: null, supDevis: false, photos });
const compris = (titre, items) => ({ id: 'compris', titre, max: null, exact: false, facultatif: false, compris: true, options: items.map((l, i) => opt('c' + (i + 1), l)) });
/* une pièce (ou un plat) par personne, à répartir entre les variétés choisies, 5 minimum par variété (comme les formules existantes) */
const parPers = (id, titre, singulier, options, extra = {}) => ({
  id, titre, singulier, max: options.length, exact: false, parPersonne: null, minParVariete: 5, uniteQuantite: null, aide: null,
  facultatif: false, variantes: null, mode: 'quantites', horsPortee: true, resume: null, supDevis: false, options, ...extra,
});

const BOKITS = [opt('bokit-morue', 'Mini bokit garni à la morue', [U + 'produit-4.webp.webp']), opt('bokit-poulet', 'Mini bokit garni au poulet', [U + 'produit-25.webp.webp']), opt('bokit-boeuf', 'Mini bokit garni au bœuf', [U + 'produit-24.webp.webp'])];
const PATES = [opt('pate-morue', 'Mini pâté antillais à la morue', [U + 'produit-16.webp.webp']), opt('pate-boeuf', 'Mini pâté antillais au bœuf', [U + 'produit-17.webp.webp']), opt('pate-porc', 'Mini pâté antillais au porc', [U + 'produit-18.webp.webp'])];

const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const REGLES = { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: true, notePrix: null };
const SERVICE = { note: null, apres: 'Le personnel de service et le pack traiteur ne sont pas compris et sont à prévoir en supplément.', items: [], titre: 'Pour votre réception', paragraphes: [] };

/* Apéro créole sans aucun choix (Jean-Luc, 2026-12-05) : mini bokit garni au poulet et mini pâté antillais au bœuf imposés */
const APERO_COMPRIS = compris('Compris dans la formule (par personne)', ['4 accras de morue', '1 boudin créole', '1 samoussa au poulet et 1 samoussa aux légumes', '1 mini bokit garni au poulet', '1 mini pâté antillais au bœuf', 'Piment']);
const APERO_INFO = '- **Les 9 pièces** : 4 accras de morue, 1 boudin créole, 1 samoussa au poulet, 1 samoussa aux légumes, 1 mini bokit garni au poulet et 1 mini pâté antillais au bœuf.';

/* Apéro créole = un APÉRITIF, pas un repas ni un dînatoire (Jean-Luc, 2026-12-05) : dit sur la fiche et dans le compositeur */
const APERO_AVERT = '- **À savoir** : c’est un apéritif, pas un repas ni un cocktail dînatoire. 9 pièces par personne ne suffisent pas à nourrir vos invités : pour un repas, choisissez l’Escale créole ou le Festin créole, ou ajoutez un plat.';
const APERO_CONSEIL = '🥂 Apéritif seulement : 9 pièces par personne, ce n’est ni un repas ni un cocktail dînatoire, cela ne suffira pas à nourrir vos invités. Pour un repas, ajoutez un plat ou choisissez l’Escale créole ou le Festin créole.';
/* Apéro créole en galerie animée (Jean-Luc, 2026-12-05) : vignette « Nos buffets » en fondu + zoom lent (cardDiapo, 4 premières photos)
   accras → boudins → samoussas → mini bokit au poulet ; la fiche défile seule (galAnimee). Le plateau au boudin coupé reste dans la galerie. */
const APERO_PHOTOS = [[M + 'accras-client-20261101.webp.webp', 'Accras de morue'], [M + 'boudins.webp.webp', 'Boudins créoles'], [M + 'samoussas.webp.webp', 'Samoussas'], [U + 'produit-25.webp.webp', 'Mini bokits garnis au poulet'], [U + 'produit-19.webp.webp', 'Plateau apéritif antillais : accras, boudins créoles et samoussas'], [U + 'produit-17.webp.webp', 'Mini pâtés antillais au bœuf']];

const FORMULES = [
  {
    slug: 'buffet-antillais-apero-creole', titre: 'Buffet apéro créole — 9 pièces cocktail par personne', prixCents: 1090, coutCents: 709, ordre: 1.5, min: 5, /* dès 5 personnes (Jean-Luc, 2026-12-05) */
    extrait: 'L’apéritif des îles : 9 pièces par personne, accras, boudin créole, samoussas au poulet et aux légumes, mini bokit au poulet et mini pâté au bœuf, livrées en plateaux prêts à poser.',
    photos: APERO_PHOTOS, diapo: true, galAnimee: true, aperoSeul: true, /* un apéritif, jamais un repas (Jean-Luc, 2026-12-05) */
    groupes: [
      APERO_COMPRIS,
    ],
    sections: [
      { note: '9 pièces par personne, livrées en plateaux prêts à poser : rien à réchauffer.', apres: 'Livré avec du piment.', items: ['4 accras de morue', '1 boudin créole', '1 samoussa au poulet', '1 samoussa aux légumes', '1 mini bokit garni au poulet', '1 mini pâté antillais au bœuf'], titre: 'Vos 9 pièces', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Pot d’entreprise, afterwork, vin d’honneur ou apéritif de mariage : un apéritif à déguster debout, plein de soleil et facile à servir.'] },
    ],
    infos: [APERO_INFO, APERO_AVERT],
    allergenes: ['Gluten', 'Œufs', 'Poissons', 'Lait', 'Céleri', 'Moutarde'],
  },
  {
    slug: 'buffet-antillais-boucane', titre: 'Buffet boucané — Accras, poulet boucané et dessert', prixCents: 2190, coutCents: 1424, ordre: 1.6,
    extrait: 'L’esprit des grillades du bord de mer : accras de morue, mini bokit, cuisse de poulet boucané ou grillée, haricots rouges ou riz aux légumes, et salade de fruits exotiques.',
    photos: [[M + 'poulet-boucane.jpg.webp', 'Cuisses de poulet boucané grillées'], [U + 'produit-19.webp.webp', 'Plateau d’entrées antillaises : accras, boudins et samoussas'], [S + 'cuisse-de-poulet-boucane-1-20261101.webp.webp', 'Cuisse de poulet boucané'], [S + 'haricot-rouges-250g-la-part-1-20261101.webp.webp', 'Haricots rouges'], [S + 'salade-de-fruits-exotiques-1-20261101.webp.webp', 'Salade de fruits exotiques']],
    groupes: [
      compris('Compris dans la formule (par personne)', ['4 accras de morue', 'Salade de fruits exotiques', 'Piment']),
      parPers('bokits', 'Votre mini bokit', 'mini bokit', BOKITS, { aide: '1 mini bokit par personne, à répartir entre les garnitures choisies.' }),
      parPers('plats', 'Votre plat', 'plat', [opt('poulet-boucane', 'Cuisse de poulet boucané', [S + 'cuisse-de-poulet-boucane-1-20261101.webp.webp', M + 'poulet-boucane.jpg.webp']), opt('poulet-grille', 'Cuisse de poulet grillée', [S + 'cuisse-de-poulet-grille-antillais-1-20261101.webp.webp'])], { aide: '1 cuisse de poulet par personne, boucanée ou grillée.', horsPortee: false }),
      { id: 'accompagnements', titre: 'Votre accompagnement', singulier: 'accompagnement', max: 1, exact: true, facultatif: false, radio: true, mode: null, options: [opt('haricots-rouges', 'Haricots rouges', [S + 'haricot-rouges-250g-la-part-1-20261101.webp.webp']), opt('riz-aux-legumes', 'Riz aux légumes', [S + 'riz-aux-legumes-1-20261101.webp.webp'])] },
    ],
    sections: [
      { note: null, apres: 'Livré avec du piment.', items: ['4 accras de morue', '1 mini bokit (morue, poulet ou bœuf)'], titre: 'Pour commencer', paragraphes: [] },
      { note: '1 cuisse par personne, à répartir entre boucané et grillé.', apres: null, items: ['Cuisse de poulet boucané', 'Cuisse de poulet grillée'], titre: 'Le plat', paragraphes: [] },
      { note: '1 accompagnement au choix.', apres: null, items: ['Haricots rouges', 'Riz aux légumes'], titre: 'L’accompagnement', paragraphes: [] },
      { note: null, apres: null, items: ['Salade de fruits exotiques'], titre: 'Le dessert', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Repas d’équipe, anniversaire ou fête de quartier : un buffet simple, généreux et plein de saveurs fumées.'] },
    ],
    infos: ['- **Compris** : 4 accras de morue, 1 mini bokit, 1 cuisse de poulet, 1 accompagnement et 1 salade de fruits exotiques par personne.', '- **Au choix** : la garniture du mini bokit, poulet boucané ou grillé, haricots rouges ou riz aux légumes.'],
    allergenes: ['Gluten', 'Œufs', 'Poissons', 'Lait', 'Céleri', 'Moutarde'],
  },
  {
    slug: 'buffet-antillais-creole-prestige', titre: 'Buffet créole prestige — Entrée + plat + dessert', prixCents: 3990, coutCents: 2594, ordre: 3.5,
    extrait: 'Le grand buffet des fêtes : crabe farci, boudin au crabe et accras, puis vivaneau, colombo de cabri ou coq roussi sans supplément, deux gratins créoles et blanc-manger coco.',
    photos: [[M + 'equipe-3-serveurs-mt.webp', 'Nos serveurs en tablier Magnolia devant un buffet antillais'], [S + 'vivaneau-au-court-bouillon-250g-la-part-1-20261101.webp.webp', 'Vivaneau au court-bouillon'], [S + 'colombo-de-cabri-1-20261101.webp.webp', 'Colombo de cabri'], [M + 'christophines-client-20261101.webp.webp', 'Gratin de christophines'], [S + 'blanc-manger-coco-la-part-1-20261101.webp.webp', 'Blanc-manger coco']],
    groupes: [
      compris('Les entrées (par personne)', ['1 crabe farci à l’antillaise', '1 boudin au crabe', '2 accras de morue']),
      parPers('plats', 'Vos plats', 'plat', [
        opt('vivaneau-court-bouillon', 'Vivaneau au court-bouillon', [S + 'vivaneau-au-court-bouillon-250g-la-part-1-20261101.webp.webp']),
        opt('vivaneau-curcuma', 'Vivaneau à la crème de curcuma', [S + 'vivaneau-a-la-creme-de-curcuma-250g-la-part-1-20261101.webp.webp']),
        opt('colombo-cabri', 'Colombo de cabri', [S + 'colombo-de-cabri-1-20261101.webp.webp']),
        opt('coq-roussi', 'Coq roussi', [S + 'coq-roussi-1-20261101.webp.webp']),
      ], { max: 2, aide: '2 plats au choix au maximum, 1 plat par personne, sans supplément.', horsPortee: false }),
      compris('Accompagnements et dessert (par personne)', ['Gratin de christophines', 'Gratin de patates douces et giraumon', 'Une part de blanc-manger coco']),
    ],
    sections: [
      { note: null, apres: 'Livré avec du piment.', items: ['1 crabe farci à l’antillaise', '1 boudin au crabe', '2 accras de morue'], titre: 'Les entrées', paragraphes: [] },
      { note: '2 plats au choix au maximum, sur la base d’un plat par personne, sans supplément.', apres: null, items: ['Vivaneau au court-bouillon', 'Vivaneau à la crème de curcuma', 'Colombo de cabri', 'Coq roussi'], titre: 'Les plats nobles', paragraphes: [] },
      { note: null, apres: null, items: ['Gratin de christophines', 'Gratin de patates douces et giraumon'], titre: 'Les accompagnements', paragraphes: [] },
      { note: null, apres: 'En option : notre animation sorbet coco antillais (1 h 30).', items: ['Blanc-manger coco'], titre: 'Le dessert', paragraphes: [] },
      { ...SERVICE, paragraphes: ['Mariage, baptême, grand anniversaire ou soirée de gala : les plats nobles des Antilles pour une réception qui marque les esprits.'] },
    ],
    infos: ['- **Entrées** : 1 crabe farci, 1 boudin au crabe et 2 accras de morue par personne.', '- **Plats** : 2 au choix parmi vivaneau au court-bouillon, vivaneau à la crème de curcuma, colombo de cabri et coq roussi, sans supplément.', '- **Accompagnements et dessert** : gratin de christophines, gratin de patates douces et giraumon, blanc-manger coco.', '- **En option** : l’animation sorbet coco antillais (1 h 30).'],
    allergenes: ['Gluten', 'Crustacés', 'Œufs', 'Poissons', 'Lait', 'Céleri', 'Moutarde', 'Sulfites'],
    propositions: [{ titre: 'Pour finir en beauté', slugs: ['animation-sorbet-coco-antillais-1h30'] }],
  },
];

const sousPhoto = f => [f.extrait, '', '**CE QUI EST COMPRIS**', ...f.infos, '', '**INFOS CLÉS**', `- **Tarif** : ${eur(f.prixCents)} TTC par personne, ${f.min || MIN} personnes minimum.`, '- **En option** : personnel de service, pack traiteur (vaisselle et serviettes) et livraison.'];

const fiche = (f, now) => {
  return {
    id: f.slug, slug: f.slug, rubrique: 'saveurs-du-monde', autresRubriques: [], sous: 'buffet-antillais', autresSous: [], rangement: 'buffets',
    titre: f.titre, prixCents: f.prixCents, coutCents: f.coutCents, prixTexte: null, unite: 'personne', min: f.min || MIN, minimumTexte: `Minimum : ${f.min || MIN} personnes`,
    extrait: f.extrait, description: [f.extrait], sousPhoto: sousPhoto(f), sousPhotoAuto: false,
    seoTitre: '', seoDescription: '', /* textes Google posés automatiquement au démarrage (et améliorables par l'IA) */
    photos: f.photos.map(([src, alt]) => ({ src, alt })), photoBuffet: f.photos[0][0], video: null, sansVideo: true,
    ...(f.diapo ? { diapo: true } : {}), ...(f.galAnimee ? { galAnimee: true } : {}),
    groupes: f.groupes, variantes: [], sections: f.sections, details: [], propositions: f.propositions || [],
    regles: { ...REGLES }, ordre: f.ordre, statut: 'visible', maison: true, tva: 10,
    allergenes: f.allergenes, allergenesAuto: false, regime: '', aCompleter: false, creeLe: now, createdAt: now, updatedAt: now,
  };
};

async function creerFormulesAntillaises(store) {
  if (await store.get('_migr/antillaisFormules1')) return false;
  const now = new Date().toISOString();
  const SEO = require('./seo');
  for (const f of FORMULES) {
    if (await store.get('produits/' + f.slug)) continue;
    const p = fiche(f, now);
    SEO.remplirProduit(p, { extraitsCommuns: new Set() }); /* textes Google du modèle simple, que l'IA améliore ensuite */
    await store.set('produits/' + f.slug, p);
  }
  await store.set('_migr/antillaisFormules1', { at: now });
  return true;
}

/* Nouveaux noms des 2 buffets antillais déjà en ligne (Jean-Luc, 2026-12-05, « C'est ok ») : la formule à deux temps devient
   « Escale créole », la formule complète « Festin créole » ; la formule reste écrite dessous, plus petit (FORMULE_RE de util.js,
   site.js et admin.js accepte ces deux mots). Adresses gardées. Textes Google automatiques refaits avec le nouveau nom
   (un texte tapé à la main n'est pas touché). Une fois (_migr/antillaisNoms1). */
const NOMS = [['buffet-antillais-entree-et-plat-ou-plat-et-dessert', 'Escale créole — Entrée + plat ou plat + dessert'], ['buffet-antillais-entree-plat-dessert', 'Festin créole — Entrée + plat + dessert']];
async function renommerBuffetsAntillais(store) {
  if (await store.get('_migr/antillaisNoms1')) return false;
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
  await store.set('_migr/antillaisNoms1', { at: now, noms: NOMS });
  return true;
}

/* Buffet créole prestige (Jean-Luc, 2026-12-05) : en tête, la photo des 3 serveurs avec le logo Magnolia sur les tabliers
   (equipe-3-serveurs-mt.webp) au lieu de celle sans logo. Une fois (_migr/prestigeTabliers1). */
async function photoPrestigeTabliers(store) {
  if (await store.get('_migr/prestigeTabliers1')) return false;
  const SANS = M + 'buffet-equipe-colombo-20261103-sans-logo-20261106.webp.webp', AVEC = { src: M + 'equipe-3-serveurs-mt.webp', alt: 'Nos serveurs en tablier Magnolia devant un buffet antillais' };
  const p = await store.get('produits/buffet-antillais-creole-prestige');
  if (p) await store.set('produits/buffet-antillais-creole-prestige', { ...p, photos: [AVEC, ...(p.photos || []).filter(ph => ph.src !== SANS && ph.src !== AVEC.src)], photoBuffet: AVEC.src, updatedAt: new Date().toISOString() });
  await store.set('_migr/prestigeTabliers1', { at: new Date().toISOString() });
  return true;
}

/* Pas de sauce chien (Jean-Luc, 2026-12-05 : « la sauce chien, on ne la vend pas ») : « Piment et sauce chien » → « Piment »
   dans les 3 nouveaux buffets. Une fois (_migr/antillaisSansSauceChien1). */
async function sansSauceChien(store) {
  if (await store.get('_migr/antillaisSansSauceChien1')) return false;
  for (const f of FORMULES) {
    const p = await store.get('produits/' + f.slug); if (!p) continue;
    const t = JSON.stringify(p), u = t.replace(/Piment et sauce chien/g, 'Piment').replace(/Livré avec piment et sauce chien\./g, 'Livré avec du piment.').replace(/,? (et )?sauce chien/gi, '');
    if (u !== t) await store.set('produits/' + f.slug, { ...JSON.parse(u), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/antillaisSansSauceChien1', { at: new Date().toISOString() });
  return true;
}

/* Apéro créole : plus de choix de garniture (Jean-Luc, 2026-12-05) ; fiche en ligne mise à jour une fois (_migr/aperoCreoleFixe1) :
   choix, composition et lignes « Les 9 pièces » / « Au choix » de la description sous le prix. */
async function aperoCreoleFixe(store) {
  if (await store.get('_migr/aperoCreoleFixe1')) return false;
  const f = FORMULES[0], p = await store.get('produits/' + f.slug);
  if (p) {
    const sp = Array.isArray(p.sousPhoto) ? p.sousPhoto.filter(l => !/^- \*\*Au choix\*\*/.test(l)).map(l => /^- \*\*Les 9 pièces\*\*/.test(l) ? APERO_INFO : l) : p.sousPhoto;
    await store.set('produits/' + f.slug, { ...p, groupes: f.groupes, sections: f.sections, extrait: p.extrait === p.description?.[0] ? f.extrait : p.extrait, description: p.extrait === p.description?.[0] ? [f.extrait, ...(p.description || []).slice(1)] : p.description, sousPhoto: Array.isArray(sp) && sp[0] === p.extrait ? [f.extrait, ...sp.slice(1)] : sp, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/aperoCreoleFixe1', { at: new Date().toISOString() });
  return true;
}

async function aperoCreoleGalerie(store) {
  if (await store.get('_migr/aperoCreoleGalerie1')) return false;
  const p = await store.get('produits/buffet-antillais-apero-creole');
  if (p) {
    const base = APERO_PHOTOS.map(([src, alt]) => ({ src, alt }));
    const autres = (p.photos || []).filter(ph => ph?.src && !base.some(b => b.src === ph.src)); /* photos ajoutées par Jean-Luc gardées, après */
    await store.set('produits/buffet-antillais-apero-creole', { ...p, photos: [...base, ...autres], photoBuffet: base[0].src, diapo: true, galAnimee: true, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/aperoCreoleGalerie1', { at: new Date().toISOString() });
  return true;
}

/* Mini bokits à l'unité du Buffet antillais à 3,50 € TTC la pièce au lieu de 2,50 € (Jean-Luc, 2026-12-05). Prix d'achat inchangé.
   Seulement les 3 fiches mini-bokit-garni-* encore à 2,50 € (pas le menu de Noël ni les plateaux). Textes où 2,50 € était écrit corrigés.
   Une fois (_migr/miniBokit350). */
async function miniBokit350(store) {
  if (await store.get('_migr/miniBokit350')) return false;
  const fix = v => typeof v === 'string' ? v.replace(/2,50\s?€/g, '3,50 €') : Array.isArray(v) ? v.map(fix) : v;
  const faits = [];
  for (const slug of ['mini-bokit-garni-morue', 'mini-bokit-garni-poulet', 'mini-bokit-garni-boeuf']) {
    const p = await store.get('produits/' + slug); if (!p || p.prixCents !== 250) continue;
    const q = { ...p, prixCents: 350, prixTexte: p.prixTexte ? fix(p.prixTexte) : p.prixTexte, updatedAt: new Date().toISOString() };
    for (const k of ['extrait', 'description', 'sousPhoto', 'seoTitre', 'seoDescription']) q[k] = fix(p[k]);
    if (p.seoAuto) q.seoAuto = Object.fromEntries(Object.entries(p.seoAuto).map(([k, v]) => [k, fix(v)]));
    await store.set('produits/' + slug, q); faits.push(slug);
  }
  await store.set('_migr/miniBokit350', { at: new Date().toISOString(), faits });
  return true;
}

/* Buffet apéro créole dès 5 personnes au lieu de 10 (Jean-Luc, 2026-12-05). Textes « 10 personnes » de la fiche corrigés. Une fois. */
async function aperoCreoleMin5(store) {
  if (await store.get('_migr/aperoCreoleMin5')) return false;
  const p = await store.get('produits/buffet-antillais-apero-creole');
  if (p) {
    const fix = v => typeof v === 'string' ? v.replace(/\b10 personnes/g, '5 personnes') : Array.isArray(v) ? v.map(fix) : v;
    const q = { ...p, min: 5, minimumTexte: 'Minimum : 5 personnes', updatedAt: new Date().toISOString() };
    for (const k of ['extrait', 'description', 'sousPhoto', 'seoTitre', 'seoDescription', 'sections']) q[k] = k === 'sections' ? (p.sections || []).map(x => ({ ...x, note: fix(x.note), apres: fix(x.apres), paragraphes: fix(x.paragraphes) })) : fix(p[k]);
    if (p.seoAuto) q.seoAuto = Object.fromEntries(Object.entries(p.seoAuto).map(([k, v]) => [k, fix(v)]));
    await store.set('produits/buffet-antillais-apero-creole', q);
  }
  await store.set('_migr/aperoCreoleMin5', { at: new Date().toISOString() });
  return true;
}

/* Mini bokits du menu de Noël aussi à 3,50 € TTC la pièce (Jean-Luc, 2026-12-05, « OUI ») ; prix d'achat inchangé.
   Le plateau de 20 et le coffret de 30 ne changent pas ici (question posée). Une fois (_migr/miniBokitNoel350). */
async function miniBokitNoel350(store) {
  if (await store.get('_migr/miniBokitNoel350')) return false;
  const fix = v => typeof v === 'string' ? v.replace(/2,[45]0\s?€/g, '3,50 €') : Array.isArray(v) ? v.map(fix) : v;
  const faits = [];
  for (const slug of ['mini-bokit-jambon-noel', 'mini-bokit-poulet-fume', 'mini-bokit-crevettes-morue']) {
    const p = await store.get('produits/' + slug); if (!p || p.prixCents == null || p.prixCents >= 350) continue;
    const q = { ...p, prixCents: 350, prixTexte: p.prixTexte ? fix(p.prixTexte) : p.prixTexte, updatedAt: new Date().toISOString() };
    for (const k of ['extrait', 'description', 'sousPhoto', 'seoTitre', 'seoDescription']) q[k] = fix(p[k]);
    if (p.seoAuto) q.seoAuto = Object.fromEntries(Object.entries(p.seoAuto).map(([k, v]) => [k, fix(v)]));
    await store.set('produits/' + slug, q); faits.push(slug);
  }
  await store.set('_migr/miniBokitNoel350', { at: new Date().toISOString(), faits });
  return true;
}

/* Plateau de 20 mini bokits à 65 € TTC au lieu de 85 € (Jean-Luc, 2026-12-05, choix « Mettre 65 € ») : un peu moins cher que
   20 mini bokits à l'unité (70 €). Prix d'achat inchangé. Une fois (_migr/plateauBokits65). */
async function plateauBokits65(store) {
  if (await store.get('_migr/plateauBokits65')) return false;
  const p = await store.get('produits/plateau-de-20-mini-bokits');
  if (p && p.prixCents === 8500) {
    const fix = v => typeof v === 'string' ? v.replace(/\b85(,00)?\s?€/g, '65 €') : Array.isArray(v) ? v.map(fix) : v;
    const q = { ...p, prixCents: 6500, prixTexte: p.prixTexte ? fix(p.prixTexte) : p.prixTexte, updatedAt: new Date().toISOString() };
    for (const k of ['extrait', 'description', 'sousPhoto', 'seoTitre', 'seoDescription']) q[k] = fix(p[k]);
    if (p.seoAuto) q.seoAuto = Object.fromEntries(Object.entries(p.seoAuto).map(([k, v]) => [k, fix(v)]));
    await store.set('produits/plateau-de-20-mini-bokits', q);
  }
  await store.set('_migr/plateauBokits65', { at: new Date().toISOString() });
  return true;
}

/* fiche en ligne : drapeau aperoSeul + textes « dînatoire » corrigés + phrase « À savoir », une fois (_migr/aperoCreoleApero1) */
async function aperoCreoleApero(store) {
  if (await store.get('_migr/aperoCreoleApero1')) return false;
  const p = await store.get('produits/buffet-antillais-apero-creole');
  if (p) {
    const fix = v => typeof v === 'string' ? (/À savoir|Apéritif seulement/.test(v) ? v : v.replace(/Le cocktail dînatoire des îles/g, 'L’apéritif des îles').replace(/un cocktail dînatoire à déguster/g, 'un apéritif à déguster').replace(/cocktail dînatoire/gi, 'apéritif').replace(/dînatoire/gi, 'apéritif')) : Array.isArray(v) ? v.map(fix) : v;
    const q = { ...p, aperoSeul: true, updatedAt: new Date().toISOString() };
    for (const k of ['extrait', 'description', 'sousPhoto', 'seoTitre', 'seoDescription']) q[k] = fix(p[k]);
    q.sections = (p.sections || []).map(x => ({ ...x, note: fix(x.note), apres: fix(x.apres), paragraphes: fix(x.paragraphes) }));
    if (p.seoAuto) q.seoAuto = Object.fromEntries(Object.entries(p.seoAuto).map(([k, v]) => [k, fix(v)]));
    if (Array.isArray(q.sousPhoto) && !q.sousPhoto.some(l => /\*\*À savoir\*\*/.test(l))) {
      const i = q.sousPhoto.findIndex(l => /^- \*\*Les 9 pièces\*\*/.test(l));
      q.sousPhoto = i >= 0 ? [...q.sousPhoto.slice(0, i + 1), APERO_AVERT, ...q.sousPhoto.slice(i + 1)] : [...q.sousPhoto, '', APERO_AVERT];
    }
    await store.set('produits/buffet-antillais-apero-creole', q);
  }
  await store.set('_migr/aperoCreoleApero1', { at: new Date().toISOString() });
  return true;
}

/* Vraies photos en tête des 3 formules de la page antillaise (Jean-Luc, 2026-12-07) : « surtout pas une photo d'IA… je préfère une photo
   moche mais vraie » ; la photo des 3 serveurs était 2 fois sur la page (Prestige + équipe/Instagram) ; l'image du Festin
   (buffet tropical aux hibiscus + vidéo de vignette) était faite par IA. Ses propres photos de buffet, avec le travelling des
   vignettes « Nos buffets » (kb-anim) : Escale = colombo de poulet en chafing-dish, Festin = buffet complet en chafing-dish,
   Prestige = colombo dans sa cocotte. L'image IA et la vidéo du Festin sont retirées de la fiche ; les autres photos restent après.
   Une fois (_migr/antillaisVraiesPhotos1). */
const VRAIES = [
  ['buffet-antillais-entree-et-plat-ou-plat-et-dessert', M + 'buffet-colombo-chafing.webp', 'Colombo de poulet, haricots rouges et gratins sur notre buffet'],
  ['buffet-antillais-entree-plat-dessert', M + 'buffet-complet.jpg.webp', 'Buffet antillais complet servi en chafing-dish'],
  ['buffet-antillais-creole-prestige', M + 'colombo.jpg.webp', 'Colombo antillais mijoté en cocotte'],
];
const IA_FESTIN = /vibrant-caribbean-tropical-buffet|antillais-buffet-7ehdd4/;
async function antillaisVraiesPhotos(store) {
  if (await store.get('_migr/antillaisVraiesPhotos1')) return false;
  const now = new Date().toISOString();
  for (const [slug, src, alt] of VRAIES) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    const autres = (p.photos || []).filter(ph => ph?.src && ph.src !== src && !IA_FESTIN.test(ph.src));
    const q = { ...p, photos: [{ src, alt }, ...autres], photoBuffet: src, diapo: false, updatedAt: now };
    if (q.video?.src && (IA_FESTIN.test(q.video.src) || IA_FESTIN.test(q.video.poster || '') || slug === 'buffet-antillais-entree-plat-dessert')) delete q.video;
    await store.set('produits/' + slug, q);
  }
  await store.set('_migr/antillaisVraiesPhotos1', { at: now });
  return true;
}

module.exports = { antillaisVraiesPhotos, APERO_CONSEIL, aperoCreoleApero, plateauBokits65, miniBokitNoel350, aperoCreoleMin5, miniBokit350, aperoCreoleGalerie, aperoCreoleFixe, creerFormulesAntillaises, renommerBuffetsAntillais, photoPrestigeTabliers, sansSauceChien, NOMS, FORMULES, MIN };
