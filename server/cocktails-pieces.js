'use strict';
/* Nombre de pièces des cocktails (Jean-Luc, 2026-12-31) : « marquer le nombre de pièces sous le titre à chaque fois, pour qu'il y ait
   une unité ». Avant, il était tantôt dans le nom (« Cocktail Premium 15 pièces »), tantôt seulement dans le texte.
   Le nom enregistré devient « Cocktail Premium — 15 pièces par personne » : coupeTitre (server/util.js) l'affiche sur deux lignes,
   comme les formules de buffet. Adresses, prix et textes inchangés ; l'ancien nom est gardé dans `anciensTitres` (nomsDe, util.js).
   Une fois (_migr/cocktailsPieces1) ; modifiable ensuite dans le Catalogue. */
const NOMS = {
  'petit-cocktail-aperitif': 'Petit Cocktail Apéritif — 7 pièces salées par personne', /* que du salé (Jean-Luc, 2026-12-31) */
  'petit-cocktail-aperitif-8-pieces': 'Petit Cocktail Apéritif — 8 pièces par personne : 5 salées et 3 sucrées', /* détail demandé par Jean-Luc le 2026-12-18 */
  'petit-cocktail-festif': 'Petit Cocktail Festif — 13 pièces salées par personne',
  'cocktail-14-pieces': 'Cocktail salé et sucré — 14 pièces par personne', /* « 14 pièces » était tout son nom */
  'cocktail-corporate-magnolia': 'Cocktail Corporate Magnolia — 15 pièces par personne',
  'cocktail-premium-15-pieces': 'Cocktail Premium — 15 pièces par personne',
  'cocktail-magnolia-avec-2-animations': 'Cocktail Magnolia avec 2 animations — 15 pièces par personne', /* 12 salées + 3 sucrées */
  'cocktail-street-food': 'Cocktail Street Food — 17 pièces par personne',
  'petit-cocktail-magnolia-18-pieces-salees-et-sucrees': 'Petit cocktail Magnolia — 18 pièces par personne',
  'cocktail-18-pieces-halal': 'Cocktail halal — 18 pièces par personne',
  'cocktail-gourmand': 'Cocktail Gourmand — 19 pièces par personne', /* 6 salées + 2 verrines + 1 cassolette + 2 parts de tarte + 2 salades + 6 sucrées */
  'cocktail-signature-magnolia': 'Cocktail Signature Magnolia — 20 pièces par personne',
  'cocktail-premium-magnolia': 'Cocktail Premium Magnolia — 20 pièces par personne',
  'grand-cocktail-magnolia': 'Grand Cocktail Magnolia — 22 pièces par personne',
  'cocktail-22-pieces-halal': 'Cocktail halal — 22 pièces par personne',
  'cocktail-sans-gluten': 'Cocktail sans gluten — 22 pièces par personne',
  'cocktail-fete-de-fin-d-annee-magnolia': 'Cocktail Fête de fin d’année Magnolia — 22 pièces par personne',
  'cocktail-premium-22-pieces-avec-animation': 'Cocktail Premium avec animation — 22 pièces par personne',
  'petit-cocktail-vegetarien-14-pieces-salees': 'Petit cocktail végétarien — 14 pièces salées par personne',
  'cocktail-vegane-15-pieces': 'Cocktail végane — 15 pièces par personne',
};
const DEJA = /\s[—·–-]\s+\d+\s*pi[eè]ces/i;

async function cocktailsPieces(store) {
  if (await store.get('_migr/cocktailsPieces1')) return false;
  const at = new Date().toISOString(), faits = [];
  for (const { id, data: p } of await store.list('produits')) {
    const titre = NOMS[p?.slug || id];
    if (!titre || !p.titre || DEJA.test(p.titre)) continue;
    await store.set('produits/' + id, { ...p, titre, anciensTitres: [...new Set([...(p.anciensTitres || []), p.titre.trim()])], updatedAt: at });
    faits.push({ id, avant: p.titre, apres: titre });
  }
  await store.set('_migr/cocktailsPieces1', { at, faits });
  return faits.length > 0;
}

/* Petit Cocktail Apéritif 7 pièces (Jean-Luc, 2026-12-31) : « c'est 7 pièces salées », « pas de pièces sucrées dans la définition »,
   « il faut bien l'indiquer ». La version 8 pièces (5 salées + 3 sucrées, demandée par lui) ne change pas. Une fois. */
const APERO = 'petit-cocktail-aperitif';
const PHRASE = 'Une formule conviviale de 7 pièces, uniquement salées.';
async function aperitifSale(store) {
  if (await store.get('_migr/aperitifSale1')) return false;
  const at = new Date().toISOString(), p = await store.get('produits/' + APERO);
  if (p) {
    const phrase = t => /^Une formule conviviale de 7 pièces\.$/.test(String(t || '').trim()) ? PHRASE : t;
    await store.set('produits/' + APERO, { ...p,
      titre: p.titre === 'Petit Cocktail Apéritif — 7 pièces par personne' ? NOMS[APERO] : p.titre,
      extrait: phrase(p.extrait), description: Array.isArray(p.description) ? p.description.map(phrase) : p.description,
      ...(Array.isArray(p.sousPhoto) ? { sousPhoto: p.sousPhoto.map(l => /^COCKTAIL APERITIF 7 PIÈCES SALÉES$/.test(l) ? '**COCKTAIL APÉRITIF : 7 PIÈCES SALÉES PAR PERSONNE**' : l) } : {}),
      ...(p.seoDescription ? { seoDescription: p.seoDescription.replace(/conviviale de 7 pièces,/, 'conviviale de 7 pièces salées,') } : {}), updatedAt: at });
  }
  await store.set('_migr/aperitifSale1', { at, fait: !!p });
  return !!p;
}

module.exports = { cocktailsPieces, aperitifSale, NOMS };
