'use strict';
/* « Repas servi à table, élaboré par le chef » (La carte Magnolia, 49,90 € TTC / pers., dès 20 personnes) devient un menu À COMPOSER
   (Jean-Luc, 2026-12-08) : « Repas servi à table selon votre choix, proposé par le chef : à vous de sélectionner ce que vous désirez. »
   - 6 entrées, 6 plats, 6 desserts au choix, pris parmi les fiches de La carte Magnolia ; une entrée, un plat et un dessert par convive
     (répartis comme les formules des buffets : groupes « en quantités », 5 minimum par choix).
   - Boissons et personnel de service : en option (plus de softs, café et thé compris), proposés au panier.
   - Prix d'achat de la fiche recalculé à chaque démarrage = pour chaque cours, le choix le plus cher à l'achat (pire cas,
     coutMenu de server/carte-menus.js) ; vide si une fiche n'a pas de prix d'achat ; jamais écrasé si coutManuel.
   Fiche réécrite une fois (_migr/repasServiChoix1) ; tout reste modifiable dans Catalogue > La carte Magnolia. */

const { coutMenu, PROPOSITIONS } = require('./carte-menus');

const SLUG = 'repas-servi-a-table-elabore-par-le-chef';
const RUB = 'carte-magnolia';
const MIGR = '_migr/repasServiChoix1';
const MIN = 20;
const PAR_CHOIX = 5;

const COURS = [
  ['entree', 'Vos entrées · 6 au choix', 'entrée', ['foie-gras-et-douceur-de-figues', 'salade-de-jeunes-pousses-aux-gambas', 'tartare-de-noix-de-saint-jacques', 'tartare-de-saumon', 'carpaccio-de-boeuf', 'carpaccio-de-tomates']],
  ['plat', 'Vos plats · 6 au choix', 'plat', ['magret-de-canard-et-sa-sauce', 'souris-d-agneau-confite', 'noix-de-saint-jacques-sauce-cremeuse', 'saumon-sauce-beurre-blanc', 'blanquette-de-veau', 'roti-de-boeuf']],
  ['dessert', 'Vos desserts · 6 au choix', 'dessert', ['paris-brest-praline', 'millefeuille-a-la-creme', 'opera-chocolat-cafe', 'entremets-chocolat-praline', 'douceur-vanille-passion', 'entremets-poire-caramel']],
];

const PHRASE = 'Repas servi à table selon votre choix, proposé par le chef : à vous de sélectionner ce que vous désirez.';
const COMPRIS = ['Le chef en cuisine', 'Les nappages', 'Les assiettes, les couverts et les serviettes', 'La verrerie'];
const OPTIONS = ['Les boissons (softs, vins, champagne)', 'Le personnel de service', 'Le plateau de fromages'];

/* options au panier : les boissons d'abord (en option), le fromage, puis l'art de la table et le service ; le personnel de service
   vient des règles de la fiche (personnel: 'service'). Une fiche absente ou masquée n'est pas montrée. */
const PROPOS = [
  ...PROPOSITIONS.filter(b => /trinquer|vin/i.test(b.titre)),
  { titre: 'Les softs', slugs: ['coca-cola-1-5-l', 'coca-cola-zero-1-5-l'] },
  { titre: 'Le fromage', slugs: ['le-trio-affine'] },
  ...PROPOSITIONS.filter(b => !/trinquer|vin/i.test(b.titre)),
];

const nom = p => String(p.titre || '').replace(/<[^>]*>/g, '').trim();
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

async function fiches(store, slugs) {
  const L = [];
  for (const s of slugs) { const p = await store.get('produits/' + s); if (p && p.statut !== 'masque' && p.rubrique === RUB) L.push(p); }
  return L;
}

/* groupe « une par convive » : le client répartit ses invités entre les choix retenus (total = nombre de personnes) */
const groupeCours = (id, titre, singulier, L) => ({
  id, titre, singulier, max: L.length, exact: false, parPersonne: null, minParVariete: PAR_CHOIX, uniteQuantite: null,
  aide: `${singulier === 'entrée' ? 'Une' : 'Un'} ${singulier} par convive : sélectionnez ${singulier === 'entrée' ? 'celles' : 'ceux'} que vous désirez et le nombre de convives pour chacun.`,
  facultatif: false, variantes: null, mode: 'quantites', horsPortee: true, resume: null, supDevis: false,
  options: L.map(p => ({ id: p.slug, label: nom(p), supCents: 0, coutCents: null, min: null, supDevis: false, photos: p.photos?.[0]?.src ? [p.photos[0].src] : [] })),
});

function textes(parCours, prixCents) {
  const listes = parCours.map(L => L.map(nom));
  const description = [
    PHRASE + ' Le chef vous propose 6 entrées, 6 plats et 6 desserts : vous retenez ceux que vous préférez et chaque convive est servi d’une entrée, d’un plat et d’un dessert.',
    'Cuisine de marché et produits de saison, servie à l’assiette. Les boissons et le personnel de service sont en option.',
  ];
  const sousPhoto = [
    PHRASE + ' Entrées, plats et desserts : c’est vous qui composez le repas de vos invités, parmi les créations du chef. Pour vos dîners de fête ou vos repas d’entreprise, dès ' + MIN + ' convives.',
    '',
    '**VOS 6 ENTRÉES AU CHOIX**', ...listes[0].map(x => '- ' + x),
    '',
    '**VOS 6 PLATS AU CHOIX**', ...listes[1].map(x => '- ' + x), '- Accompagnements du plat compris, à choisir',
    '',
    '**VOS 6 DESSERTS AU CHOIX**', ...listes[2].map(x => '- ' + x),
    '',
    '**INFOS CLÉS**',
    `- **Tarif** : ${eur(prixCents)} TTC par personne, ${MIN} personnes minimum.`,
    '- **Compris** : le chef, les nappages, la vaisselle, les couverts, les serviettes et la verrerie.',
    '- **En option** : les boissons et le personnel de service.',
  ];
  const sections = [
    ...COURS.map(([, titre], i) => ({ note: null, apres: null, items: listes[i], titre: titre.replace(/^Vos /, ''), paragraphes: [] })),
    { note: null, apres: null, items: COMPRIS, titre: 'Compris dans la prestation', paragraphes: [] },
    { note: null, apres: null, items: OPTIONS, titre: 'En option', paragraphes: [] },
  ];
  return { description, sousPhoto, sections };
}

async function repasServiChoix(store) {
  if (await store.get(MIGR)) return false;
  const p = await store.get('produits/' + SLUG);
  if (!p) return false;
  const parCours = [];
  for (const [, , , slugs] of COURS) parCours.push(await fiches(store, slugs));
  if (parCours.some(L => !L.length)) return false;
  const prixCents = p.prixCents || 4990;
  const groupes = [];
  COURS.forEach(([id, titre, singulier], i) => {
    groupes.push(groupeCours(id, titre, singulier, parCours[i]));
    /* accompagnements gratuits du plat : ceux de la première fiche plat (comme les menus de La carte) */
    if (id === 'plat') { const acc = (parCours[i][0].groupes || []).find(g => g.id === 'accompagnements'); if (acc) groupes.push(JSON.parse(JSON.stringify(acc))); }
  });
  const { description, sousPhoto, sections } = textes(parCours, prixCents);
  const allergenes = [...new Set(parCours.flat().flatMap(x => x.allergenes || []))];
  const now = new Date().toISOString();
  await store.set('produits/' + SLUG, {
    ...p, prixCents, prixTexte: null, unite: 'personne', min: Math.max(MIN, +p.min || 0), minimumTexte: `Minimum : ${Math.max(MIN, +p.min || 0)} personnes`,
    extrait: PHRASE, description, sousPhoto, sousPhotoAuto: false, sections, groupes,
    details: ['Boissons et personnel de service en option.'],
    propositions: PROPOS.map(b => ({ ...b, slugs: [...b.slugs] })),
    regles: { ...(p.regles || {}), personnel: 'service' },
    allergenes: allergenes.length ? allergenes : (p.allergenes || []), allergenesAuto: false,
    coutCents: coutMenu(parCours), aCompleter: false, updatedAt: now,
  });
  await store.set(MIGR, { at: now });
  return true;
}

/* prix d'achat remis à jour à chaque démarrage d'après les fiches choisies (pire cas par cours) */
async function coutRepasServi(store) {
  const p = await store.get('produits/' + SLUG);
  if (!p || p.coutManuel) return false;
  const parCours = [];
  for (const g of p.groupes || []) {
    if (g.mode !== 'quantites') continue;
    parCours.push(await fiches(store, (g.options || []).map(o => o.id)));
  }
  if (!parCours.length) return false;
  const cout = coutMenu(parCours);
  if (cout === (p.coutCents ?? null)) return false;
  await store.set('produits/' + SLUG, { ...p, coutCents: cout, updatedAt: new Date().toISOString() });
  return true;
}

module.exports = { SLUG, COURS, PHRASE, MIN, repasServiChoix, coutRepasServi, textes };
