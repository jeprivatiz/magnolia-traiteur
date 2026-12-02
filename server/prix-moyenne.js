'use strict';
/* Prix ramenés dans la moyenne du marché traiteur Île-de-France (Jean-Luc, 2026-12-02), d'après le tableau
   tarifs/prix-a-l-unite-a-revoir.xlsx (dossier du projet). Trop cher → baissé au milieu de la fourchette ; trop bas → remonté.
   Prix d'achat = prix de vente − 35 % (à renégocier avec les fournisseurs). Une seule fois (_migr/prixMoyenne) ;
   tout reste modifiable au back-office. Un prix déjà dans la fourchette n'est pas touché (seules les fiches listées changent).
   [spécialité, titre (expression), prix TTC en centimes, autres champs] ; la première règle qui correspond s'applique. */
const PIECE = { unite: 'pièce', contenuPortion: '', minimumTexte: 'Minimum de commande : 5 pièces' };
const REGLES = [
  /* Libanais : bouchées vendues jusque-là « par 2 » → à la pièce */
  ['buffet-libanais', /^falafel/, 190, PIECE],
  ['buffet-libanais', /^kebb/, 150, PIECE],
  ['buffet-libanais', /^(sanbousek|fatayer|rikakat)/, 140, PIECE],
  ['buffet-libanais', /^(roulade|manakish)/, 150, PIECE],
  ['buffet-libanais', /^(boulgh?our|riz)/, 300, {}],
  ['buffet-libanais', /^(mohallabiech|meghli)/, 350, { unite: 'pot' }],
  ['buffet-libanais', /^(halawet|osmaliyeh)/, 220, { unite: 'pièce' }],
  ['buffet-libanais', /^(brochettes de chich taouk|shawarma|kefta|aubergine fondante|daoud bacha)/, 1050, {}],
  /* Chinois */
  ['buffet-chinois', /^nems au (poulet|porc)/, 150, PIECE],
  ['buffet-chinois', /^rouleaux de printemps/, 230, PIECE],
  ['buffet-chinois', /^riz cantonais/, 450, {}],
  ['buffet-chinois', /^(nouilles sautees aux crevettes|nouilles sautees a la viande|riz saute thai)/, 500, {}],
  ['buffet-chinois', /^(riz saute|nouilles sautees aux legumes|chou chinois|soja saute|champignons noirs|legumes chop suey|pommes de terre sautees)/, 430, {}],
  /* Antillais */
  ['buffet-antillais', /^mini bokit garni/, 250, {}],
  ['buffet-antillais', /^crabe farci/, 550, {}],
  /* Africain */
  ['buffet-africain', /^curry d.agneau/, 1700, {}],
  ['buffet-africain', /^salade de fruits exotiques/, 450, {}],
  /* Indien + népalais : plats au-dessus de 17 € la portion */
  ['*indien', /^(gambas maison|gambas tandoori|mixed grill|biryani royal|cotelettes d.agneau|chow chow royal)/, 1790, {}],
  ['*indien', /^biryani (a l.agneau|aux crevettes)/, 1650, {}],
  ['*indien', /^biryani au poulet/, 1490, {}],
  ['*indien', /^biryani aux legumes/, 1350, {}],
  ['*indien', /^(daal bhaat mashu|bhutuwa)/, 1650, {}],
  ['*indien', /^daal bhaat tarkari/, 1450, {}],
  ['*indien', /^(agneau(?! tikka$)|baigan mutton|bhuna gosht|shahi keema|crevettes|prawn(?! salade)|fish (bengali|green)|sipi goan|chow chow (a l.agneau|aux crevettes))/, 1590, {}],
  ['*indien', /^(chicken (?!tandoori|65)|butter chicken|poulet makhan|chow chow au poulet)/, 1450, {}],
  ['*indien', /^(traven karela|chow chow vegetarien)/, 1350, {}],
  /* Indien : pains, riz, desserts, samossas */
  ['*indien', /^(cheese naan|keema naan|kashmiri naan|naan a l.ail|paratha|masala kulcha)/, 400, {}],
  ['*indien', /^riz (cachemiri|kashmiri|jeera|mattar|au safran)/, 350, {}],
  ['*indien', /^(pista kulfi|mango kulfi|salade de fruits de goa)/, 480, {}],
  ['*indien', /^(halwa|kheer)/, 480, {}],
  ['*indien', /^gulab jamun/, 180, { unite: 'pièce' }],
  ['*indien', /^samossas? legumes/, 150, { unite: 'pièce' }],
  ['*indien', /^samossa a l.agneau/, 180, { unite: 'pièce' }],
];
const net = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '\'').trim();
const regleDe = p => REGLES.find(([sous, re]) => (sous === '*indien' ? ['buffet-indien', 'specialites-nepalaises'].includes(p.sous) : p.sous === sous) && re.test(net(p.titre)));

async function prixMoyenne(store) {
  if (await store.get('_migr/prixMoyenne')) return [];
  const faits = [];
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || (p.groupes || []).length || p.prixCents == null) continue;
    const r = regleDe(p);
    if (!r) continue;
    const [, , prix, extra] = r;
    const seo = p.seoAuto ? { seoAuto: null, ...(p.seoTitre === p.seoAuto.titre ? { seoTitre: '' } : {}), ...(p.seoDescription === p.seoAuto.description ? { seoDescription: '' } : {}) } : {};
    const cout = Math.round(prix * 0.65);
    faits.push({ id, sous: p.sous, titre: p.titre, avant: p.prixCents, uniteAvant: p.unite, apres: prix, unite: extra.unite || p.unite, coutAvant: p.coutCents ?? null, cout });
    await store.set('produits/' + id, { ...p, ...seo, ...extra, ...(extra.unite === 'pièce' && p.unite !== 'pièce' && !('contenuPortion' in extra) ? { contenuPortion: '' } : {}), prixCents: prix, prixTexte: null, coutCents: cout, aCompleter: false, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/prixMoyenne', { at: new Date().toISOString(), faits });
  if (faits.length) console.log(`[demarrage] ${faits.length} prix ramenés dans la moyenne du marché (achat = vente − 35 %)`);
  return faits;
}

module.exports = { prixMoyenne, REGLES, regleDe };
