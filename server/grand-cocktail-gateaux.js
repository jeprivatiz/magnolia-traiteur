'use strict';
/* Grand Cocktail Magnolia, 22 pièces (Jean-Luc, 2026-12-29) : « le client doit pouvoir, dans la partie dessert, choisir entre les petits
   fours sucrés et des grands gâteaux proportionnellement au nombre d'invités ». Les gâteaux sont ceux du catalogue (32, 16 et 10 parts) ;
   même prix par personne, plus un forfait quand les gâteaux coûtent plus que les petits fours remplacés (2026-12-30, `chiffrer`). Règle de calcul : public/js/gateaux.js. Le groupe se modifie dans le back-office (Choix proposés au client) :
   une option dont le nom dit « N parts » est un gâteau. Une seule fois (_migr/grandCocktailGateaux1). */
const GAT = require('../public/js/gateaux');

const SLUG = 'grand-cocktail-magnolia';
const GATEAUX = [
  ['fraisier-32-parts', 'Fraisier 32 parts', '/site/c/douceurs/fraisier.webp'],
  ['gateau-chocolat-32-parts', 'Gâteau chocolat 32 parts', '/site/c/douceurs/gateau-chocolat.webp'],
  ['framboisine-32-parts', 'Framboisine 32 parts', '/site/c/douceurs/framboisine-3.webp'],
  ['craqueline-16-parts', 'Craqueline 16 parts', '/site/c/douceurs/craqueline-3.webp'],
  ['croquant-caramel-16-parts', 'Croquant caramel 16 parts', '/site/c/douceurs/croquant-caramel-3.webp'],
  ['tarte-duo-chocolat-10-parts', 'Tarte duo chocolat 10 parts', '/site/c/douceurs/tarte-chocolat-3.webp'],
];
const PETITS_FOURS = 'Petits fours sucrés (6 pièces par personne)';
const TITRE_OU = '**OU, À LA PLACE DES PETITS FOURS, DE GRANDS GÂTEAUX :**';
const estDessert = l => /^\**\s*DESSERT\b/.test(String(l || ''));
const estOu = l => String(l || '').startsWith('**OU, À LA PLACE DES PETITS FOURS');

/* fiches = Map slug → fiche : seulement les gâteaux en vente, avec leur photo du catalogue */
function groupe(fiches = null) {
  return { id: 'dessert', titre: 'Dessert', mode: 'gateaux', max: null, exact: false, facultatif: true,
    options: [{ id: 'petits-fours', label: PETITS_FOURS, supCents: 0, coutCents: null },
      ...GATEAUX.filter(([slug]) => !fiches || (fiches.get(slug) && fiches.get(slug).statut !== 'masque'))
        .map(([slug, label, photo]) => ({ id: slug, label, supCents: 0, coutCents: null, photos: [fiches?.get(slug)?.photos?.[0]?.src || photo] }))] };
}

async function gateauxGrandCocktail(store) {
  if (await store.get('_migr/grandCocktailGateaux1')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p && !(p.groupes || []).some(g => g.mode === 'gateaux')) {
    const fiches = new Map();
    for (const [slug] of GATEAUX) { const x = await store.get('produits/' + slug); if (x) fiches.set(slug, x); }
    const g = groupe(fiches);
    if (GAT.gateaux(g).length) {
      /* texte de Jean-Luc gardé : titre « Dessert » précisé et liste des gâteaux ajoutée à la fin */
      const sp = [].concat(p.sousPhoto || []), i = sp.findIndex(estDessert);
      const sousPhoto = i < 0 ? sp : [...sp.slice(0, i), '**DESSERT AU CHOIX : PETITS FOURS SUCRÉS OU GRANDS GÂTEAUX**', ...sp.slice(i + 1), '', TITRE_OU, ...GAT.gateaux(g).map(o => '- ' + o.label)];
      /* allergènes des gâteaux proposés, en plus de ceux déjà cochés */
      const allergenes = [...new Set([...(p.allergenes || []), ...[...fiches.values()].flatMap(x => x.allergenes || [])])];
      await store.set('produits/' + SLUG, { ...p, groupes: [...(p.groupes || []), g], sousPhoto, allergenes, sansAllergene: false, updatedAt: new Date().toISOString() });
    }
  }
  await store.set('_migr/grandCocktailGateaux1', { at: new Date().toISOString(), fait: !!p });
  return true;
}

/* devis et bon de commande : la composition suit le dessert choisi (écrit sur la ligne), sinon les deux possibilités restent.
   Gâteaux choisis → plus de petits fours dans la liste, pour que la cuisine ne prépare pas les deux. */
function selonDessert(p, ligne, items = []) {
  const g = (p?.groupes || []).find(x => x.mode === 'gateaux');
  if (!g || !ligne && !items.length) return p;
  const txt = [ligne?.detail, ligne?.note, ...items.filter(x => x?.nom).map(x => `${x.nom} × ${x.n || 1}`)].filter(Boolean).join(', ').toLowerCase();
  const pris = GAT.gateaux(g).filter(o => txt.includes(o.label.toLowerCase())), pf = GAT.petitsFours(g);
  const sp = [].concat(p.sousPhoto || []), d = sp.findIndex(estDessert), ou = sp.findIndex(estOu);
  if (d < 0) return p;
  if (pris.length) {
    const nb = o => (new RegExp(o.label.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*×\\s*(\\d+)').exec(txt) || [])[1];
    const avant = sp.slice(0, d).filter(l => !/^\**\s*\d+\s+pi[eè]ces\s+par\s+personne\s*\**$/i.test(l)).map(l => l.replace(/\s+et\s+\d+\s+pi[eè]ces\s+sucr[ée]es/i, ' par personne et grands gâteaux au dessert'));
    return { ...p, sections: [], sousPhoto: [...avant, '**DESSERT : GRANDS GÂTEAUX**', ...pris.map(o => '- ' + o.label + (nb(o) ? ' × ' + nb(o) : ''))] };
  }
  if (pf && ou > d && txt.includes(pf.label.toLowerCase())) return { ...p, sousPhoto: sp.slice(0, ou).map((l, i) => i === d ? '**DESSERT**' : l) };
  return p;
}

/* Valeur des gâteaux et des petits fours, pour le supplément (Jean-Luc, 2026-12-30 : « fais le calcul exact pour que on ne perde pas d'argent »).
   Achat d'un gâteau = prix d'achat TTC de sa fiche. Achat des petits fours = les plateaux sucrés cochés pour la formule dans Gestion des
   plateaux (prix HT du plateau retenu ÷ ses pièces × pièces par personne), + TVA. Valeur de vente = achat ÷ 0,65 : le supplément garde 35 %
   de marge (seuil vert de Jean-Luc), donc jamais sous l'achat. Suit tout seul les changements de prix. Sans prix connu : relevé du 2026-12-30. */
const MARGE = 0.35, PF_SECOURS = 396;
const ACHATS_SECOURS = { 'fraisier-32-parts': 10690, 'gateau-chocolat-32-parts': 9790, 'framboisine-32-parts': 9790, 'craqueline-16-parts': 4790, 'croquant-caramel-16-parts': 4490, 'tarte-duo-chocolat-10-parts': 2990 };
function achatPetitsFours(formule, plateaux) {
  const PM = require('./plateaux-metro'), parId = new Map((plateaux || []).map(x => [x.id, x]));
  const L = PM.parPersonne({ ...formule, plateaux: (formule?.plateaux || []).map(c => ({ ...parId.get(c.id), parPers: c.parPers })).filter(x => x.nom && !x.archive) }).filter(x => x.type === 'sucre' && x.parPersEff > 0);
  let ht = 0;
  for (const x of L) { const o = PM.offreRetenue(x), pieces = +o?.pieces || x.pieces; if (!(o?.prixCents > 0 && pieces > 0)) return null; ht += o.prixCents / pieces * x.parPersEff; }
  return ht > 0 ? Math.floor(ht * (1 + PM.TVA_PLATEAUX / 100)) : null;
}
/* fiche du catalogue → mêmes groupes, avec `coutCents` (jamais envoyé au client) et `valCents` sur chaque option ; rien n'est enregistré */
function chiffrer(p, ficheDe, formule, plateaux) {
  if (!(p?.groupes || []).some(g => g.mode === 'gateaux')) return p;
  const pf = achatPetitsFours(formule, plateaux) ?? PF_SECOURS;
  return { ...p, groupes: p.groupes.map(g => g.mode !== 'gateaux' ? g : { ...g, options: (g.options || []).map(o => {
    const gateau = GAT.parts(o) > 0, cout = gateau ? ficheDe(o.id)?.coutCents ?? ACHATS_SECOURS[o.id] ?? null : pf;
    return { ...o, coutCents: cout, valCents: cout == null ? null : +(cout / (1 - MARGE)).toFixed(4) };
  }) }) };
}

/* une seule fois (2026-12-30) : phrase sur le supplément et allergènes de la composition écrite sur la fiche (saumon, truite, thon, sardines ;
   crevettes ; Saint-Jacques ; soja, teriyaki ; sésame ; moutarde ; céleri des canapés Saveurs d'évasion), en plus de ceux déjà cochés */
const ALLERGENES = ['Gluten', 'Crustacés', 'Œufs', 'Poissons', 'Soja', 'Lait', 'Fruits à coque', 'Céleri', 'Moutarde', 'Sésame', 'Sulfites', 'Mollusques'];
const TEXTE_SUP = 'Pour un petit groupe, un supplément peut s’ajouter selon les gâteaux choisis : il s’affiche avant l’envoi de votre demande.';
async function supplementGrandCocktail(store) {
  if (await store.get('_migr/grandCocktailGateaux2')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const sp = [].concat(p.sousPhoto || []), tous = [...new Set([...ALLERGENES, ...(p.allergenes || [])])];
    await store.set('produits/' + SLUG, { ...p, allergenes: tous, sansAllergene: false, allergenesAuto: false,
      sousPhoto: sp.some(estOu) && !sp.includes(TEXTE_SUP) ? [...sp, '', TEXTE_SUP] : sp, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/grandCocktailGateaux2', { at: new Date().toISOString(), fait: !!p });
  return true;
}

module.exports = { chiffrer, achatPetitsFours, supplementGrandCocktail, ALLERGENES, TEXTE_SUP, SLUG, GATEAUX, PETITS_FOURS, groupe, gateauxGrandCocktail, selonDessert };
