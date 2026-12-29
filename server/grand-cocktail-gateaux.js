'use strict';
/* Grand Cocktail Magnolia, 22 pièces (Jean-Luc, 2026-12-29) : « le client doit pouvoir, dans la partie dessert, choisir entre les petits
   fours sucrés et des grands gâteaux proportionnellement au nombre d'invités ». Les gâteaux sont ceux du catalogue (32, 16 et 10 parts) ;
   même prix par personne. Règle de calcul : public/js/gateaux.js. Le groupe se modifie dans le back-office (Choix proposés au client) :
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

module.exports = { SLUG, GATEAUX, PETITS_FOURS, groupe, gateauxGrandCocktail, selonDessert };
