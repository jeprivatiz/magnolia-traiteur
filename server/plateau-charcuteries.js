'use strict';
/* Plateau de charcuteries (Jean-Luc, 2026-12-08) : sa composition dans la « Description sous la photo » de la fiche
   (affichée aussi avec les plateaux à partager de la page Plateaux repas). Texte de Jean-Luc, tel quel. Une fois. */
const SLUG = 'plateau-de-charcuteries';
const SOUS_PHOTO = [
  'Ce plateau de charcuteries, composé de produits rigoureusement sélectionnés, est parfait pour un complément de buffet ou un cocktail apéritif :',
  '',
  '- 10 tranches de jambon à l’ancienne filière Label Rouge',
  '- 10 tranches de jambon cru de Parme',
  '- 10 tranches de pavé au poivre',
  '- 10 tranches de rôti de porc supérieur',
  '- 10 tranches de mousse de canard au porto',
  '- 10 tranches de coppa filière Label Rouge',
  '- 10 tranches de rôti de bœuf cuit',
  '',
  'Décoration légumes et condiments.',
];
async function composition(store) {
  if (await store.get('_migr/plateauCharcuteries1')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) await store.set('produits/' + SLUG, { ...p, sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false, sousPhotoAvant: p.sousPhoto ?? null, updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauCharcuteries1', { at: new Date().toISOString() });
  return !!p;
}
module.exports = { SLUG, SOUS_PHOTO, composition };

/* Plateau de la semaine (plateau-repas-du-jour) : 23 € TTC, prix d'achat 11 € TTC (Jean-Luc, 2026-12-08). Une fois. */
async function prixSemaine23(store) {
  if (await store.get('_migr/plateauSemaine23')) return false;
  const id = 'plateau-repas-du-jour', p = await store.get('produits/' + id);
  if (p) await store.set('produits/' + id, { ...p, prixCents: 2300, coutCents: 1100, prixAvant: { prixCents: p.prixCents, coutCents: p.coutCents ?? null }, updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauSemaine23', { at: new Date().toISOString() });
  return !!p;
}
module.exports.prixSemaine23 = prixSemaine23;

/* Plateau Fleur de Kyoto (Jean-Luc, 2026-12-08) : 22 pièces = 7 sushis saumon, 4 California rolls, 7 makis saumon, 4 makis avocat ;
   prix de vente inchangé ; l'assortiment de 22 pièces s'achète 15 € (lu TTC, comme ses autres prix d'achat). Entrée : le client
   garde le CHOIX salade de chou ou soupe miso (écrit en toutes lettres). Fiche technique : le plat devient l'assortiment acheté ;
   prix d'achat du plateau recalculé (matière + emballage, TVA 10 %). Une fois. */
const KYOTO = 'plateau-repas-fleur-de-kyoto';
const KYOTO_PIECES = '22 pièces : 7 sushis saumon, 4 California rolls, 7 makis saumon et 4 makis avocat';
const KYOTO_EXTRAIT = KYOTO_PIECES + ' · Salade de chou ou soupe miso, au choix · Dessert au choix.';
const KYOTO_PLAT = '- **Plat** : assortiment de ' + KYOTO_PIECES + ', avec wasabi, sauce soja salée et sauce soja sucrée';
const KYOTO_ENTREE = '- **Entrée au choix** : salade de chou à la japonaise, sauce sésame, ou soupe miso (à réchauffer 1 minute au micro-ondes)';
const KYOTO_ACHAT_TTC = 1500;
async function kyoto22(store) {
  if (await store.get('_migr/kyoto22')) return false;
  const FT = require('./fiches-techniques');
  const p = await store.get('produits/' + KYOTO), now = new Date().toISOString();
  if (p) {
    const sousPhoto = (p.sousPhoto || []).map(l => /^- \*\*Plat\*\* : assortiment de \d+ pièces/.test(l) ? KYOTO_PLAT : /^- \*\*Entrée au choix\*\* : soupe miso/.test(l) ? KYOTO_ENTREE : l);
    const groupes = (p.groupes || []).map(g => g.id !== 'entree' ? g : { ...g, options: [...(g.options || [])].sort((a, b) => (/salade/i.test(b.label) ? 1 : 0) - (/salade/i.test(a.label) ? 1 : 0)) });
    let f = await store.get('fichesTechniques/' + KYOTO), coutCents = p.coutCents;
    if (f) {
      const elements = (f.elements || []).map(e => e.titre !== 'Plat' ? e : { ...e, nom: 'Assortiment de ' + KYOTO_PIECES + ', avec wasabi, sauce soja salée et sauce soja sucrée',
        ingredients: [{ nom: 'Assortiment 22 pièces (acheté 15 € TTC)', qte: 1, unite: 'pièce', prixCents: Math.round(KYOTO_ACHAT_TTC / 1.1) },
          ...(e.ingredients || []).filter(i => /gingembre|wasabi|sauce soja/i.test(i.nom))] });
      f = { ...f, elements, majLe: now };
      await store.set('fichesTechniques/' + KYOTO, f);
      const c = FT.calculs(f, p); coutCents = Math.round((c.matiere + c.emballage) * 1.1);
    }
    await store.set('produits/' + KYOTO, { ...p, extrait: KYOTO_EXTRAIT, description: (p.description || []).map(d => d === p.extrait ? KYOTO_EXTRAIT : d), sousPhoto, groupes, coutCents, coutAvant: p.coutCents ?? null, updatedAt: now });
  }
  await store.set('_migr/kyoto22', { at: now });
  return !!p;
}
module.exports.kyoto22 = kyoto22;

/* Prix fixés par Jean-Luc le 2026-12-08 (prix d'achat lus TTC, comme ses autres) : Fiesta de Valence 19,90 € / achat 9,90 € ;
   Jardin potager 21,90 € / achat 9 €. Exceptions voulues à « aucun plateau sous 23,90 € ». Une fois. */
const PRIX_1208 = { 'plateau-repas-fiesta-de-valence': [1990, 990], 'plateau-repas-jardin-potager': [2190, 900] };
async function valence1990(store) {
  if (await store.get('_migr/valence1990')) return false;
  let n = 0;
  for (const [id, [prixCents, coutCents]] of Object.entries(PRIX_1208)) {
    const p = await store.get('produits/' + id); if (!p) continue;
    await store.set('produits/' + id, { ...p, prixCents, coutCents, prixAvant: { prixCents: p.prixCents, coutCents: p.coutCents ?? null }, updatedAt: new Date().toISOString() }); n++;
  }
  await store.set('_migr/valence1990', { at: new Date().toISOString() });
  return n > 0;
}
module.exports.valence1990 = valence1990;

/* Jean-Luc (2026-12-08) : « toutes les boissons pour les plateaux repas, Coca normal, Evian, eau pétillante et jus d'orange à 1,50 €
   au lieu de 1 € ». Boissons SANS ALCOOL en supplément (Coca-Cola, Coca-Cola Zéro, Evian, San Pellegrino, jus d'orange) : 1 € → 1,50 € TTC,
   prix d'achat inchangés. Bières, bouteilles, boisson offerte du plateau de la semaine et boisson incluse du Prestige : inchangées. Une fois. */
const softA150 = t => typeof t === 'string' ? t.replace(/(Boissons sans alcool en supplément\*\* : )1 € TTC/, '$11,50 € TTC').replace(/(boissons( sans alcool)? sont en supplément : )1 € TTC/i, '$11,50 € TTC') : t;
async function softs150(store) {
  if (await store.get('_migr/plateauxSofts150')) return false;
  let n = 0;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== 'plateaux-repas') continue;
    let change = false;
    const groupes = (p.groupes || []).map(g => {
      if (g.id !== 'boisson' || !g.libre) return g;
      const options = (g.options || []).map(o => (!/biere|asahi|tsingtao|kingfisher/i.test(o.id) && o.supCents === 100) ? (change = true, { ...o, supCents: 150 }) : o);
      const aide = softA150(g.aide); if (aide !== g.aide) change = true;
      return { ...g, options, aide };
    });
    const sousPhoto = (p.sousPhoto || []).map(softA150);
    if (sousPhoto.some((l, i) => l !== p.sousPhoto[i])) change = true;
    if (!change) continue;
    await store.set('produits/' + id, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() }); n++;
  }
  await store.set('_migr/plateauxSofts150', { at: new Date().toISOString(), n });
  return n > 0;
}
module.exports.softs150 = softs150;

/* Jean-Luc (2026-12-08) : partout où l'on dit de réchauffer le plat 2 minutes au micro-ondes, ajouter « en remuant à mi-chauffe ».
   Textes des fiches plateaux repas (extrait, description, texte sous la photo) et textes de la rubrique. Une fois ; texte déjà complété gardé. */
const MI_CHAUFFE = ', en remuant à mi-chauffe';
const RE_2MIN = /2 minutes de chauffe|2 min(?:utes)?\b(?: au micro-ondes)?(?:,? dans (?:son|leur) bol(?: kraft)?)?(?:, couvercle retiré)?/;
const miChauffe = t => (typeof t !== 'string' || /mi-chauffe/.test(t) || !/micro-ondes|réchauff|chauffe/i.test(t)) ? t
  : t.replace(RE_2MIN, m => m.replace(/^2 min\b(?!utes)/, '2 minutes') + MI_CHAUFFE);
async function remuerMiChauffe(store) {
  if (await store.get('_migr/plateauxMiChauffe')) return false;
  let n = 0;
  const L = v => Array.isArray(v) ? v.map(miChauffe) : miChauffe(v);
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== 'plateaux-repas') continue;
    const q = { ...p, extrait: L(p.extrait), description: L(p.description), sousPhoto: L(p.sousPhoto) };
    if (JSON.stringify([q.extrait, q.description, q.sousPhoto]) === JSON.stringify([p.extrait, p.description, p.sousPhoto])) continue;
    await store.set('produits/' + id, { ...q, updatedAt: new Date().toISOString() }); n++;
  }
  const r = await store.get('rubriques/plateaux-repas');
  if (r && r.textesSections) {
    const ts = Object.fromEntries(Object.entries(r.textesSections).map(([k, v]) => [k, miChauffe(v)]));
    if (JSON.stringify(ts) !== JSON.stringify(r.textesSections)) await store.set('rubriques/plateaux-repas', { ...r, textesSections: ts });
  }
  await store.set('_migr/plateauxMiChauffe', { at: new Date().toISOString(), n });
  return true;
}
module.exports.remuerMiChauffe = remuerMiChauffe;
module.exports.miChauffe = miChauffe;

/* Jean-Luc (2026-12-08) : plateau Case créole : les 2 boudins créoles sont remplacés par 5 accras de morue (fiche, texte, allergènes,
   fiche technique). La phrase « Vous préférez les accras ? … » est retirée, et celle du Soleil des îles qui renvoyait aux boudins aussi. Une fois. */
const CASE = 'plateau-repas-case-creole';
async function caseCreoleAccras(store) {
  if (await store.get('_migr/caseCreoleAccras')) return false;
  const p = await store.get('produits/' + CASE), now = new Date().toISOString();
  const rb = t => typeof t === 'string' ? t.replace(/2 boudins créoles(?: \([^)]*\))?/g, m => /\(/.test(m) ? '5 accras de morue croustillants (100 g)' : '5 accras de morue') : t;
  if (p) {
    const sousPhoto = (p.sousPhoto || []).filter(l => !/^Vous préférez les accras/.test(l))
      .map(l => /^- \*\*Entrée\*\*/.test(l) ? '- **Entrée** : 5 accras de morue croustillants (100 g)' : rb(l))
      .filter((l, i, a) => !(l === '' && a[i - 1] === ''));
    const allergenes = [...new Set([...(p.allergenes || []), 'Poissons'])];
    await store.set('produits/' + CASE, { ...p, extrait: rb(p.extrait), description: Array.isArray(p.description) ? p.description.map(rb) : rb(p.description), sousPhoto, allergenes,
      seoDescription: rb(p.seoDescription), ...(p.seoAuto ? { seoAuto: { ...p.seoAuto, description: rb(p.seoAuto.description) } } : {}),
      photos: (p.photos || []).filter(x => !/boudin/i.test(`${x?.src || x || ''} ${x?.alt || ''}`)), avantAccras: { extrait: p.extrait, sousPhoto: p.sousPhoto }, updatedAt: now });
    const f = await store.get('fichesTechniques/' + CASE);
    if (f) await store.set('fichesTechniques/' + CASE, { ...f, majLe: now, elements: (f.elements || []).map(e => !/^Entrée/.test(e.titre || '') ? e
      : { ...e, nom: '5 accras de morue', grammes: 100, ingredients: [{ nom: 'Accras de morue', qte: 5, unite: 'pièce', prixCents: 18 }] }) });
  }
  const s = await store.get('produits/plateau-repas-soleil-accras');
  if (s && (s.sousPhoto || []).some(l => /^Vous préférez le boudin/.test(l))) await store.set('produits/plateau-repas-soleil-accras', { ...s, sousPhoto: s.sousPhoto.filter(l => !/^Vous préférez le boudin/.test(l)).filter((l, i, a) => !(l === '' && a[i - 1] === '')), updatedAt: now });
  await store.set('_migr/caseCreoleAccras', { at: now });
  return !!p;
}
module.exports.caseCreoleAccras = caseCreoleAccras;

/* Jean-Luc (2026-12-08) : « toutes les bières seront à 3 € TTC et pas à 1 € ou 2 € » : bières en supplément des plateaux repas
   (Heineken, Tsingtao, Asahi, Kingfisher…) à 3 € TTC, prix d'achat inchangés ; textes sous la photo et aides mis à jour.
   Bière comprise d'un plateau (supplément 0 €, ex. Prestige) : inchangée. Une fois. */
const RE_BIERE = /^(?:biere|bière)|asahi|tsingtao|kingfisher|heineken/i;
const biereA3 = t => typeof t === 'string' ? t.replace(/(bières? [^;,()]*?(?:\([^)]*\))?)(?: :)? \d+(?:,\d+)? €( TTC)?/gi, (m, a, ttc) => a + ' 3 €' + (ttc || '')) : t;
async function bieres3(store) {
  if (await store.get('_migr/plateauxBieres3')) return false;
  let n = 0;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== 'plateaux-repas') continue;
    let change = false;
    const groupes = (p.groupes || []).map(g => {
      const options = (g.options || []).map(o => (RE_BIERE.test(o.id || '') && o.supCents > 0 && o.supCents !== 300) ? (change = true, { ...o, supCents: 300 }) : o);
      const aide = biereA3(g.aide); if (aide !== g.aide) change = true;
      return { ...g, options, aide };
    });
    const sousPhoto = (p.sousPhoto || []).map(biereA3);
    if (sousPhoto.some((l, i) => l !== p.sousPhoto[i])) change = true;
    if (!change) continue;
    await store.set('produits/' + id, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() }); n++;
  }
  await store.set('_migr/plateauxBieres3', { at: new Date().toISOString(), n });
  return n > 0;
}
module.exports.bieres3 = bieres3;
module.exports.biereA3 = biereA3;

/* Jean-Luc (2026-12-08) : plateau Saveurs de Beyrouth vendu 22,90 € TTC, prix d'achat 12 € (saisi comme ses autres prix d'achat). Une fois. */
async function beyrouth2290(store) {
  if (await store.get('_migr/beyrouth2290')) return false;
  const id = 'plateau-repas-saveurs-de-beyrouth', p = await store.get('produits/' + id);
  if (p) await store.set('produits/' + id, { ...p, prixCents: 2290, coutCents: 1200, prixAvant: { prixCents: p.prixCents, coutCents: p.coutCents ?? null }, updatedAt: new Date().toISOString() });
  await store.set('_migr/beyrouth2290', { at: new Date().toISOString() });
  return !!p;
}
module.exports.beyrouth2290 = beyrouth2290;

/* Jean-Luc (2026-12-08) : plateau Fleur de Kyoto (sushis et makis), dessert au choix = fondant au chocolat (2 pièces), litchis
   ou salade de fruits ; gâteau au chocolat et cheesecake japonais retirés. Module de commande + texte sous la photo + extrait. Une fois. */
const KYOTO_DESSERTS = [
  { id: 'fondant-au-chocolat', label: '2 fondants au chocolat', supCents: 0 },
  { id: 'litchis', label: 'Litchis', supCents: 0 },
  { id: 'salade-de-fruits', label: 'Salade de fruits', supCents: 0 },
];
const KYOTO_LIGNE_DESSERT = '- **Dessert au choix** : 2 fondants au chocolat, litchis ou salade de fruits';
async function kyotoDesserts(store) {
  if (await store.get('_migr/kyotoDesserts')) return false;
  const id = 'plateau-repas-fleur-de-kyoto', p = await store.get('produits/' + id);
  if (p) {
    const groupes = (p.groupes || []).map(g => g.id === 'dessert' ? { ...g, options: KYOTO_DESSERTS.map(o => ({ ...o })) } : g);
    const sousPhoto = (p.sousPhoto || []).map(l => /^- \*\*Dessert/.test(l) ? KYOTO_LIGNE_DESSERT : l);
    const ext = t => typeof t === 'string' ? t.replace(/Gâteau au chocolat, fondant ou cheesecake japonais/, '2 fondants au chocolat, litchis ou salade de fruits') : t;
    await store.set('produits/' + id, { ...p, groupes, sousPhoto, extrait: ext(p.extrait), description: Array.isArray(p.description) ? p.description.map(ext) : p.description, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/kyotoDesserts', { at: new Date().toISOString() });
  return !!p;
}
module.exports.kyotoDesserts = kyotoDesserts;

/* Texte Google (seoDescription) du Saveurs de Beyrouth : encore « 27,90 € » après le passage à 22,90 € (2026-12-08). Une fois. */
async function beyrouthSeo(store) {
  if (await store.get('_migr/beyrouthSeo')) return false;
  const id = 'plateau-repas-saveurs-de-beyrouth', p = await store.get('produits/' + id);
  const ok = p && typeof p.seoDescription === 'string' && p.seoDescription.includes('27,90 €');
  if (ok) await store.set('produits/' + id, { ...p, seoDescription: p.seoDescription.replace(/27,90 €/g, '22,90 €'), updatedAt: new Date().toISOString() });
  await store.set('_migr/beyrouthSeo', { at: new Date().toISOString() });
  return !!ok;
}
module.exports.beyrouthSeo = beyrouthSeo;
