'use strict';
/* « Nous composons votre cocktail ou buffet français » (Jean-Luc, 2026-11-29), page Cocktails & buffets français.
   Même principe que le compositeur végétarien (server/composer.js) : calcul sans IA, réponse immédiate, proposition
   modifiable puis ajoutée à Ma sélection pour la demande de devis.
   Le client choisit cocktail ou buffet, son nombre d'invités, son budget TTC (par personne ou au total), puis
   Boissons / Vin / Personnel oui ou non, et des options tirées de la rubrique Les indispensables.
   Ordre voulu par Jean-Luc : d'abord la nourriture dans le budget, ensuite les boissons, le vin, le personnel et les
   options. Si le budget ne suffit pas pour ces éléments, on le dit en les nommant (ils restent dans la proposition,
   le client peut les retirer). Règles : formules 10 invités minimum (ou le minimum de la fiche), 1 personne de service
   pour 25 invités, 4 h minimum. */
const { rangementDe } = require('./seed');
const { MARGE_BUDGET, packConseille, CONSEIL_PACK, composer, sortes: sortesDe } = require('./composer');
/* Même compositeur sur une page de spécialité (Jean-Luc, 2026-11-29 : Buffet antillais) : « Votre sélection » = Buffet
   (les formules buffet de la spécialité) ou Produits à l'unité (entrées, plats, accompagnements, desserts de la spécialité,
   composés pour le nombre d'invités par server/composer.js). Boissons, vin, personnel, options, budget : identiques. */
const RUB_VEGE = 'traiteur-vegetarien-vegan';
function produitsSpe(c, spe) {
  /* d'abord les fiches de la spécialité elle-même, puis celles qu'elle partage (accras, samoussas…), chacune dans l'ordre de la carte */
  return [...c.bySlug.values()].filter(p => p && p.rubrique !== RUB_VEGE && (p.sous === spe || (p.autresSous || []).includes(spe) || p.rubrique === spe))
    .sort((a, b) => (a.sous === spe ? 0 : 1) - (b.sous === spe ? 0 : 1) || (a.ordre ?? 0) - (b.ordre ?? 0));
}
/* produits proposés en premier en « Produits à l'unité » (Jean-Luc, 2026-11-29) : antillais = colombo de poulet d'abord
   (meilleure marge), puis cuisse de poulet boucané */
/* Planteur maison (Jean-Luc, 2026-11-29) : choix proposé sur le compositeur antillais, 1 litre pour 3 invités ; affiché à la place
   de la bière (« 🍹 Planteur (maison, 1 litre) », Jean-Luc 2026-11-30 : plus de Heineken dans aucun moteur, seul le chinois garde la Tsingtao) */
const AVEC_PLANTEUR = new Set(['buffet-antillais']), PLANTEUR_INVITES_PAR_LITRE = 3;
const PRIORITES = { 'buffet-antillais': {
  plats: { toujours: [/colombo de poulet/i], ensuite: [/cuisse de poulet boucan/i] },
  /* nos basiques antillais, toujours en entrée (Jean-Luc, 2026-11-30) */
  entrees: { toujours: [/boudin/i, /^a[c]{1,2}ras/i, /samoussa/i] },
},
/* Buffet chinois (2026-11-30) : les nems toujours en entrée ; première proposition = les classiques d'un buffet chinois */
'buffet-chinois': {
  entrees: { toujours: [/^nems aux crevettes/i], ensuite: [/assortiment de bouch[ée]es vapeur/i, /^samoussas au b/i] },
  /* variété (2026-11-30) : une viande et un poisson, pas de crevettes en plat puisque les nems en ont */
  plats: { ensuite: [/poulet aux noix de cajou/i, /filet de poisson [àa] la sauce aigre-douce/i] },
  feculents: { ensuite: [/riz cantonais/i] },
},
/* Buffet indien et Buffet libanais (2026-11-30) : première proposition = les classiques (choix de Claude) */
'buffet-indien': {
  entrees: { ensuite: [/^samossas l[ée]gumes/i, /^chicken tikka salade/i, /^oignon bhajia/i] },
  plats: { ensuite: [/^butter chicken/i, /^agneau rogan josh/i] },
  feculents: { ensuite: [/^naan$/i, /^riz au safran/i] },
},
'buffet-libanais': {
  entrees: { ensuite: [/^houmous/i, /^taboul[ée]/i, /^falafel/i] },
  plats: { ensuite: [/chich taouk/i, /^kefta/i] },
  feculents: { ensuite: [/^riz oriental aux vermicelles/i] },
  desserts: { ensuite: [/^baklawa/i] },
} };
/* « Sans porc » (Jean-Luc, 2026-11-30, Buffet chinois et Buffet antillais) : avec les choix à l'unité, aucun produit contenant du porc.
   Repéré d'après le nom, la description et la composition ; en cas de doute (recettes chinoises qui en contiennent
   d'habitude : riz cantonais au jambon, bouchées et raviolis à la viande, rouleaux de printemps, bò bún ; antillais : tous les boudins (sang de porc ou boyau de porc),
   assortiments et coffrets qui contiennent du boudin, haricots rouges souvent cuits avec du porc salé), le produit est écarté. */
/* La carte Magnolia (Jean-Luc, 2026-11-30) : repas servi à l'assiette, pas de buffet. Entrée + plat + dessert, entrée + plat
   ou plat + dessert, fromage en option ; une seule entrée, un seul plat, un seul dessert pour tous les invités ;
   « Art de la table » mis en avant (souvent des mariages) : assiettes, couverts et verres pour chaque invité. */
const CARTE = 'carte-magnolia';
const SORTES_CARTE = { entrees: 1, plats: 1, feculents: 0, desserts: 1 };
/* dès 20 invités, 2 plats : un poisson et une viande (Jean-Luc, 2026-11-30), quantités réparties entre les deux */
const CARTE_DEUX_PLATS = 20;
const POISSON = /poisson|cabillaud|saumon|saint-jacques|thon|bar\b|dorade|sole|lotte|crevette|gambas|homard|langouste|truite|merlu|colin|daurade/i;
const FAMILLES_CARTE = { plats: p => POISSON.test(p.titre || '') ? 'poisson' : 'viande' };
/* Variété des menus de spécialité (Jean-Luc, 2026-11-30, Buffet chinois) : ingrédient principal d'un produit, jamais deux fois
   entre les entrées et les plats d'un même menu (une seule entrée aux crevettes, pas de plat aux crevettes s'il y en a déjà) ;
   2 plats = de préférence une viande ET un poisson ou des fruits de mer ; 2 desserts différents. */
const INGREDIENTS = [['crevette', /crevette|crustac|gambas|prawn|hacao|scampi|dombr[ée]s aux crevettes/i], ['crabe', /crabe/i], ['langouste', /langouste|homard/i],
  ['saint-jacques', /saint-jacques/i], ['seiche', /seiche|calamar|sipi|poulpe|chatrou|lambi/i], ['morue', /morue/i],
  ['poisson', /poisson|fish|cabillaud|saumon|thon|lotte|vivaneau|\bbar\b|dorade|daurade|battera/i], ['canard', /canard/i],
  ['poulet', /poulet|chicken|murg|volaille|\bcoq\b|yakitori|taouk/i], ['porc', /porc|travers/i], ['boeuf', /b(œ|oe|o)uf|beef|kefta|keema/i],
  ['agneau', /agneau|mutton|gosht|cabri|lamb|rogan|kofta/i], ['grenouille', /grenouille/i]];
const MER = new Set(['crevette', 'crabe', 'langouste', 'saint-jacques', 'seiche', 'morue', 'poisson']);
const ingredientDe = p => (INGREDIENTS.find(([, re]) => re.test(p.titre || '')) || [''])[0];
const FAMILLES_SPE = { plats: { de: p => { const i = ingredientDe(p); return MER.has(i) ? 'mer' : i ? 'viande' : 'autre'; }, ordre: ['viande', 'mer'] } };
/* service à table : 1 personne de service pour 10 invités (Jean-Luc, 2026-11-30), contre 1 pour 25 en buffet */
const INVITES_PAR_SERVEUR_TABLE = 10;
const ART_TABLE = ['vaisselle-complete', 'set-de-vaisselle-complet-par-personne', 'grand-pack-traiteur-vaisselle-en-dur'];
const CONSEIL_ART = '🍽️ Art de la table : assiettes, couverts et verres pour chacun de vos invités. Une belle table, rien à prévoir, et nous reprenons tout après la réception.';
/* « Entrées en assortiment » (Jean-Luc, 2026-11-30) : 5e choix du Buffet indien, entrées à l'unité seulement */
const AVEC_ASSORTIMENT = new Set(['buffet-indien', 'buffet-chinois']);
/* ordre des choix de « Votre sélection » (Jean-Luc, 2026-11-30 : chinois = assortiment d'entrées en premier, buffet en dernier) */
const ORDRE_CHOIX = { 'buffet-chinois': ['unite-e', 'unite-ep', 'unite', 'unite-pd', 'buffet'] };
/* mot affiché à la place d'« Entrée » dans les choix du moteur (Jean-Luc, 2026-11-30 : « Mezzés, plat, dessert », « Mezzés + plat ») */
const MOT_ENTREE = { 'buffet-libanais': 'Mezzés' };
const AVEC_SANS_PORC = new Set(['buffet-chinois', 'buffet-antillais', 'buffet-indien', 'buffet-libanais', 'carte-magnolia']);
const PORC = /porc|lardons?|jambon|saucisses?|chorizo|bacon|saindoux/i;
const PORC_DOUTE = /riz cantonais|assortiment de bouch[ée]es vapeur|raviolis p[ée]kinois|raviolis vietnamiens|rouleaux de printemps|b[òo]\s*b[úu]n|potage p[ée]kinois|toasts aux crevettes|riz gluant|boudin|assiette cr[ée]ole|assortiment d.entr[ée]es antillaises|coffret antillais|haricots rouges|momos|tartiflette|bourguignon|paupiette|bolognaise/i;
const texteProduit = p => [p.titre, p.extrait, ...(p.description || []), p.sousPhoto, JSON.stringify(p.sections || []), JSON.stringify(p.details || [])].join(' ');
const avecPorc = p => PORC.test(texteProduit(p)) || PORC_DOUTE.test(p.titre || '');
const cuisineDe = spe => String(spe || '').replace(/^buffet-/, '').replace(/-/g, ' ');
/* plateaux à partager « à la française » pour compléter jusqu'au budget (rubrique Coffrets & plateaux) */
const COMPLEMENTS = /fromage|charcut|crudit|fruits|mini[ -]?(cheese|burger|wrap|club)/i;
/* nombre d'invités servis par un plateau ou un coffret, lu dans sa fiche */
function servis(p) {
  const t = [p.titre, p.extrait, ...(p.description || [])].join(' ');
  const m = t.match(/pour\s+(\d{1,2})(?:\s*(?:à|\/|-)\s*(\d{1,2}))?\s*pers/i);
  if (m) return +(m[2] || m[1]);
  const k = String(p.titre || '').match(/(\d{1,3})\s*(?:mini|brochettes|pi[èe]ces)/i);
  return k ? +k[1] : 10;
}
function completer(c, reste, invites, depasse = 0, spe = '') {
  /* spécialité : ses propres coffrets, corbeilles et assortiments à partager */
  const P = spe ? produitsSpe(c, spe).filter(p => p.statut !== 'masque' && p.prixCents > 0 && /coffret|corbeille|assortiment|plateau/i.test(p.titre || '') && !/pack/i.test(p.titre || '') && !/^(pi[èe]ce|portion)s?$/i.test(String(p.unite || '').trim()))
    : (c.byRub.get('coffrets-plateaux') || []).filter(p => p.statut !== 'masque' && p.prixCents > 0 && COMPLEMENTS.test(p.titre || ''))
      .filter(p => !/antill|japon|italien|liban|chinois|bokit/i.test(p.titre || ''));
  /* un complément est toujours prévu pour TOUS les invités, ou pas du tout (Jean-Luc, 2026-11-29 : « une entrée pour
     60 personnes, ça sert à quoi ») : « par personne » = 1 par invité ; coffret « pour 8 à 10 personnes » = 1 pour 10 invités ;
     plateau de 20 pièces ou brochettes = 1 pièce par invité ; sinon 1 pour 10 invités. Une seule fois chaque sorte. */
  const bloc = p => /personne/i.test(p.unite || '') ? Math.max(p.min || 1, invites) : Math.max(p.min || 1, Math.ceil(invites / servis(p)));
  const cout = p => bloc(p) * p.prixCents;
  const n = new Map(), libres = () => P.filter(p => !n.has(p));
  for (let tour = 0; tour < 60 && reste > 0; tour++) {
    /* le plus cher qui tient dans ce qui reste ; à la fin, le moins cher s'il ne fait pas dépasser de plus de 5 % */
    const q = libres().filter(p => cout(p) <= reste).sort((a, b) => cout(b) - cout(a))[0]
      || libres().filter(p => cout(p) - reste <= depasse).sort((a, b) => cout(a) - cout(b))[0];
    if (!q) break;
    n.set(q, bloc(q)); reste -= cout(q);
  }
  return [...n.entries()].map(([p, k]) => ({ groupe: 'Pour compléter', slug: p.slug, titre: p.titre, rubrique: p.rubrique, unite: p.unite, min: p.min || 1, prixCents: p.prixCents, qte: k,
    photo: p.photos?.[0]?.src || '', href: `/${p.rubrique}/${p.slug}`, info: `${eu(p.prixCents)} / ${p.unite || 'unité'}`, conseil: '✨ Ajouté pour profiter pleinement de votre budget : retirez-le si vous préférez.' }));
}

const RUB_FOOD = 'cocktails-buffets', RUB_BOISSONS = 'boissons', RUB_OPTIONS = 'indispensables';
const MIN_INVITES = 10;
/* Softs : 1 bouteille par personne (Jean-Luc, 2026-11-29), toujours la moins chère de chaque sorte, répartie ainsi :
   35 % eau plate, 25 % eau gazeuse, 15 % Coca-Cola, 15 % Coca-Cola Zéro, 10 % jus d'orange.
   Arrondi : les bouteilles restantes vont d'abord à l'eau plate, puis à l'eau gazeuse (« plutôt plus d'eau »). */
const SOFTS_PAR_PERSONNE = 1;
const SOFTS = [
  [/evian|eau (min[ée]rale|plate)/i, 35],
  [/pellegrino|eau gazeuse|eau p[ée]tillante/i, 25],
  [/coca(?!.*z[ée]ro)/i, 15],
  [/coca.*z[ée]ro/i, 15],
  [/jus d.orange/i, 10],
];
/* Bière (Jean-Luc, 2026-11-30) : choix « Bière » à part dans le moteur (Oui / Non, comme le vin), 1 canette de 33 cl pour 2 invités, la moins chère des canettes
   de bière en ligne et avec un prix dans La cave (Heineken 33 cl) ; rien tant que la fiche n'a pas de prix. */
const BIERE_INVITES_PAR_CANETTE = 2;
const BIERE = /bi[eè]re|heineken|tsingtao/i;
/* choix « Bière » SEULEMENT sur le moteur Buffet chinois, avec la Tsingtao (Jean-Luc, 2026-11-30) : retiré de tous les autres
   moteurs (la Heineken sert aux plateaux repas livrés). */
const BIERE_SPE = { 'buffet-chinois': /tsingtao/i };
const BIERE_NOM = { 'buffet-chinois': 'chinoise, Tsingtao 33 cl' };
/* Vin : 1 bouteille de 75 cl pour 3 invités (2 verres chacun), en nombre de bouteilles 50 % blanc, 30 % rouge, 20 % rosé
   (Jean-Luc, 2026-11-29) ; le moins cher de chaque couleur ; les bouteilles restantes de l'arrondi vont d'abord au blanc */
const VIN_INVITES_PAR_BOUTEILLE = 3;
const VINS = [['vins-blancs', 50], ['vins-rouges', 30], ['vins-roses', 20]];
/* N bouteilles réparties selon les parts : plus grands restes d'abord, à égalité dans l'ordre de la liste */
function repartir(N, parts) {
  const tot = parts.reduce((t, x) => t + x, 0), Q = parts.map(x => Math.floor(N * x / tot));
  parts.map((x, i) => [N * x / tot - Q[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, N - Q.reduce((t, q) => t + q, 0)).forEach(([, i]) => Q[i]++);
  return Q;
}
/* Personnel : 1 personne de service pour 25 invités, 4 heures minimum (fiche « Personnel de service polyvalent ») */
const INVITES_PAR_SERVEUR = 25, HEURES_PERSONNEL = 4;
const SLUG_PERSONNEL = 'personnel-de-service-polyvalent';

const eu = c => (Math.round(c) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ | /g, ' ') + ' €';
const coupe = t => String(t || '').split(/\s+[—·]\s+/)[0];

/* formules du cocktail ou du buffet : fiches « par personne » avec un prix */
/* Cocktail apéritif ou dînatoire (Jean-Luc, 2026-11-29) : un cocktail dînatoire remplace le repas, c'est au minimum
   15 à 18 pièces par personne ; en dessous (ex. Petit cocktail apéritif, 7 pièces), c'est un cocktail d'apéritif.
   Le nombre de pièces est lu dans le nom ou le texte de la fiche (« 22 pièces ») ; une fiche sans nombre n'est proposée qu'en dînatoire. */
const DINATOIRE_MIN_PIECES = 15;
function pieces(p) {
  const t = [p.titre, p.extrait, ...(p.description || []), ...(p.sousPhoto || [])].join(' ');
  const m = t.match(/(\d{1,2})\s*pi[èe]ces?/i); /* le premier nombre cité = le total (« 20 pièces raffinées : 14 salées… ») */
  return m ? +m[1] : null;
}
/* formule de spécialité : entrée (ou mezzés) + plat + dessert d'abord ; « … ou … » (au choix) compte une étape de moins */
const complete = p => { const t = p.titre || ''; return /entr[ée]e|mezz[ée]/i.test(t) + /plat/i.test(t) + /dessert/i.test(t) - / ou /i.test(t); };
function formules(c, type, moment = '', spe = '') {
  /* spécialité : ses formules buffet par personne, de la plus complète (la plus chère) à la plus simple */
  if (spe) return produitsSpe(c, spe).filter(p => p.statut !== 'masque' && p.prixCents > 0 && /personne/i.test(p.unite || '') && rangementDe(p) === 'buffets').sort((a, b) => complete(b) - complete(a) || b.prixCents - a.prixCents);
  /* dessertSeul (Buffet tout sucré) : un buffet de desserts ne remplace jamais le repas */
  const L = (c.byRub.get(RUB_FOOD) || []).filter(p => p.statut !== 'masque' && p.prixCents > 0 && /personne/i.test(p.unite || '') && !p.dessertSeul);
  let t = L.filter(p => (type === 'buffet' ? /buffet/i : /cocktail/i).test(p.titre || ''));
  if (type !== 'buffet' && moment) {
    const m = t.filter(p => { const n = pieces(p); return moment === 'aperitif' ? n != null && n < DINATOIRE_MIN_PIECES : n == null || n >= DINATOIRE_MIN_PIECES; });
    if (m.length) t = m;
  }
  return (t.length ? t : L).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
}
/* options de la rubrique Les indispensables (avec un prix) : bandeau défilant du compositeur */
function options(c) {
  return (c.byRub.get(RUB_OPTIONS) || []).filter(p => p.statut !== 'masque' && p.prixCents > 0 && !p.personnel)
    .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
}
/* quantité conseillée d'une option selon son unité ; toujours modifiable par le client */
const INVITES_PAR_TABLE = 20;
/* explication écrite sur la ligne */
function conseilOption(p, invites, n) {
  const u = String(p.unite || '').toLowerCase();
  if (/table/.test(u)) return `🍽️ Tables traiteur pour présenter le buffet : 1 table pour ${INVITES_PAR_TABLE} invités, soit ${n} pour ${invites} invités.`;
  if (/nappe/.test(u)) return `Une nappe par table traiteur (1 table pour ${INVITES_PAR_TABLE} invités), soit ${n} pour ${invites} invités.`;
  return '';
}
function qteOption(p, invites) {
  const u = String(p.unite || '').toLowerCase(), m = p.min || 1;
  let n = m;
  if (/personne|chaise|couvert/.test(u)) n = invites;
  /* tables traiteur pour poser le buffet, pas des tables d'invités (Jean-Luc, 2026-11-29) : 1 pour 20 invités, la nappe suit */
  else if (/table|nappe/.test(u)) n = Math.ceil(invites / INVITES_PAR_TABLE);
  else if (/mange/.test(u)) n = Math.ceil(invites / 10);
  else if (/rack/.test(u)) n = Math.ceil(invites / 25);
  return Math.max(m, n);
}
const ligne = (p, qte, groupe, extra = {}) => ({ groupe, slug: p.slug, titre: p.titre, rubrique: p.rubrique, unite: p.unite, min: p.min || 1, prixCents: p.prixCents, qte, photo: p.photos?.[0]?.src || '', href: `/${p.rubrique}/${p.slug}`, info: `${eu(p.prixCents)} / ${p.unite || 'unité'}`, ...extra });
const somme = L => L.reduce((s, l) => s + l.qte * l.prixCents, 0);

/* choix par défaut d'une formule à options (Buffet des traditions : 3 salades) : les premières, modifiables ensuite */
function choixParDefaut(p) {
  const choix = {}, labels = [];
  for (const g of p.groupes || []) {
    if (g.compris || g.mode === 'quantites' || g.facultatif) continue;
    const n = g.radio ? 1 : (g.max || (g.options || []).length);
    const o = (g.options || []).filter(x => !x.supCents && !x.supDevis).slice(0, n);
    if (!o.length) continue;
    choix[g.id] = o.map(x => x.id); labels.push(...o.map(x => x.label));
  }
  return { choix, resume: labels.join(', ') };
}

function composerFrancais(c, { type = 'cocktail', moment = 'dinatoire', invites = 30, budgetCents = 0, budgetTotal = false, boissons = false, biere = false, vin = false, personnel = false, planteur = false, options: opts = [], essai = 0, spe = '', sansDessert = false, sansEntree = false, seulesEntrees = false, sansPorc = false, fromage = false, artTable = false } = {}) {
  spe = spe && produitsSpe(c, spe).length ? spe : '';
  const carte = spe === CARTE;
  if (carte) type = 'unite';
  type = spe ? (type === 'unite' ? 'unite' : 'buffet') : type === 'buffet' ? 'buffet' : 'cocktail';
  moment = type !== 'cocktail' ? '' : moment === 'aperitif' ? 'aperitif' : 'dinatoire';
  const cuisine = cuisineDe(spe);
  sansDessert = type === 'unite' && !!sansDessert;
  sansEntree = type === 'unite' && !sansDessert && !!sansEntree;
  seulesEntrees = type === 'unite' && AVEC_ASSORTIMENT.has(spe) && !!seulesEntrees;
  sansPorc = type === 'unite' && AVEC_SANS_PORC.has(spe) && !!sansPorc;
  fromage = carte && !!fromage;
  const services = [!sansEntree && 'entrée', carte && Math.round(+invites || 0) >= CARTE_DEUX_PLATS ? 'poisson ou viande' : 'plat', fromage && 'fromage', !sansDessert && 'dessert'].filter(Boolean);
  const nomType = carte ? `menu Magnolia (${services.join(', ')})${sansPorc ? ' sans porc' : ''}` : spe ? (type === 'unite' ? (seulesEntrees ? `assortiment d’entrées ${cuisine}${/ien$/.test(cuisine) ? 'nes' : 'es'}` : sansDessert ? `menu ${cuisine} entrée + plat` : sansEntree ? `menu ${cuisine} plat + dessert` : `menu ${cuisine} à l’unité`) + (sansPorc ? ' sans porc' : '') : `buffet ${cuisine}`) : type === 'buffet' ? 'buffet' : moment === 'aperitif' ? 'cocktail apéritif' : 'cocktail dînatoire';
  invites = Math.max(MIN_INVITES, Math.min(2000, Math.round(+invites || 0)));
  essai = Math.max(0, Math.min(50, Math.round(+essai || 0)));
  const budget = budgetCents > 0 ? Math.round(budgetTotal ? budgetCents : budgetCents * invites) : 0;
  const messages = [];

  /* 1. ce qui s'ajoute à la nourriture, dans l'ordre : (art de la table), boissons, vin, personnel, options */
  const extras = [];
  if (carte && artTable) {
    const p = ART_TABLE.map(s => c.bySlug.get(s)).find(x => x && x.statut !== 'masque' && x.prixCents > 0);
    if (p) extras.push({ nom: 'l’art de la table', lignes: [ligne(p, Math.max(p.min || 1, invites), 'Art de la table', { conseil: CONSEIL_ART })] });
  }
  if (boissons) {
    const B = c.byRub.get(RUB_BOISSONS) || [];
    /* toujours le moins cher de chaque sorte, pour tenir le budget du client (Jean-Luc, 2026-11-29) :
       un jus d'orange moins cher ajouté dans La cave de Magnolia sera pris automatiquement */
    const P = SOFTS.map(([re, part]) => ({ part, p: B.filter(p => p.statut !== 'masque' && p.prixCents > 0 && re.test(p.titre || '')).sort((a, b) => a.prixCents - b.prixCents)[0] })).filter(x => x.p);
    if (P.length) {
      const Q = repartir(Math.ceil(invites * SOFTS_PAR_PERSONNE), P.map(x => x.part)); /* à égalité : eau plate, puis eau gazeuse… */
      const L = P.filter((x, i) => Q[i] > 0).map(x => ligne(x.p, Math.max(x.p.min || 1, Q[P.indexOf(x)]), 'Boissons'));
      extras.push({ nom: 'les boissons', lignes: L });
    }
  }
  if (biere && BIERE_SPE[spe]) {
    const T = (c.byRub.get(RUB_BOISSONS) || []).filter(p => p.statut !== 'masque' && p.prixCents > 0 && BIERE.test(p.titre || '') && /canette|33 ?cl/i.test(p.titre || '')).sort((a, b) => a.prixCents - b.prixCents);
    const bi = T.find(p => BIERE_SPE[spe].test(p.titre || ''));
    if (bi) extras.push({ nom: 'la bière', lignes: [ligne(bi, Math.max(bi.min || 1, Math.ceil(invites / BIERE_INVITES_PAR_CANETTE)), 'Bière')] });
  }
  if (vin) {
    const B = (c.byRub.get(RUB_BOISSONS) || []).filter(p => p.statut !== 'masque' && p.prixCents > 0);
    const moinsCher = k => B.filter(p => rangementDe(p) === k || p.rangement === k).sort((a, b) => a.prixCents - b.prixCents)[0];
    const V = VINS.map(([k, part]) => ({ p: moinsCher(k), part })).filter(x => x.p);
    if (V.length) {
      const N = Math.ceil(invites / VIN_INVITES_PAR_BOUTEILLE), Q = repartir(N, V.map(x => x.part));
      /* règle validée par Jean-Luc (2026-11-29), écrite sur la première ligne de vin */
      const conseil = `🍷 Nous avons prévu 1 bouteille de vin pour ${VIN_INVITES_PAR_BOUTEILLE} personnes (${N} bouteilles pour ${invites} invités) : vous pouvez en ajouter si vous le souhaitez.`;
      extras.push({ nom: 'le vin', lignes: V.map((x, i) => [x, Q[i]]).filter(([, q]) => q > 0).map(([x, q], i) => ligne(x.p, Math.max(x.p.min || 1, q), 'Vins', i ? {} : { conseil })) });
    }
  }
  if (planteur && AVEC_PLANTEUR.has(spe)) {
    const B = [...c.bySlug.values()].filter(p => p && p.statut !== 'masque' && p.prixCents > 0 && /planteur/i.test(p.titre || ''));
    const p = B.find(x => x.slug === 'planteur-maison') || B.find(x => x.rubrique === RUB_BOISSONS) || B[0];
    if (p) {
      const L = Math.ceil(invites / PLANTEUR_INVITES_PAR_LITRE);
      extras.push({ nom: 'le planteur maison', lignes: [ligne(p, Math.max(p.min || 1, L), 'Planteur maison', { conseil: `🍹 Planteur maison : 1 litre pour ${PLANTEUR_INVITES_PAR_LITRE} personnes, soit ${L} litres pour ${invites} invités. À consommer avec modération.` })] });
    }
  }
  if (personnel) {
    const p = c.bySlug.get(SLUG_PERSONNEL);
    const nb = Math.max(1, Math.ceil(invites / (carte ? INVITES_PAR_SERVEUR_TABLE : INVITES_PAR_SERVEUR)));
    if (p && p.statut !== 'masque' && p.prixCents > 0) {
      extras.push({ nom: 'le personnel de service', lignes: [ligne(p, nb * HEURES_PERSONNEL, 'Personnel', { resume: `${nb} personne${nb > 1 ? 's' : ''} × ${HEURES_PERSONNEL} h`, info: `${nb} personne${nb > 1 ? 's' : ''} × ${HEURES_PERSONNEL} h = ${nb * HEURES_PERSONNEL} heures · ${eu(p.prixCents)} / heure`,
        /* conseil bien visible sur la ligne (Jean-Luc, 2026-11-29) : 1 personne de service pour 25 invités, arrondi au-dessus */
        conseil: carte ? `👥 Repas servi à table : 1 personne de service pour ${INVITES_PAR_SERVEUR_TABLE} invités, soit ${nb} pour ${invites} invités` : `👥 Pour ${invites} invités, nombre de personnes de service recommandé : ${nb}` })] });
    }
  }
  const O = options(c);
  for (const s of [...new Set((opts || []).map(String))]) {
    const p = O.find(x => x.slug === s);
    if (p) extras.push({ nom: '« ' + coupe(p.titre).replace(/^(Notre|Nos) /i, '') + ' »', lignes: [(n => ligne(p, n, 'Options', conseilOption(p, invites, n) ? { conseil: conseilOption(p, invites, n) } : {}))(qteOption(p, invites))] });
  }
  const coutExtras = extras.reduce((t, e) => t + somme(e.lignes), 0);

  /* 2. la nourriture d'abord : la formule la plus généreuse qui laisse la place aux extras, sinon celle qui tient seule */
  const F = type === 'unite' ? [] : formules(c, type, moment, spe);
  const qteF = p => Math.max(p.min || MIN_INVITES, invites);
  const coutF = p => qteF(p) * p.prixCents;
  let f = null, gardes = extras.length, complements = [];
  /* sous le budget, le Petit pack traiteur passe avant les plateaux (Jean-Luc, 2026-11-29), sauf si le client a déjà pris un pack ou de la vaisselle */
  const dejaPack = carte || (opts || []).some(o => /pack|vaisselle/i.test(String(o))); /* carte : jamais le Petit pack (buffet) */
  const pk = budget && !dejaPack ? packConseille(c, invites) : null;
  const lignePack = pk && ligne(pk.p, pk.qte, 'Pour une réception réussie', { conseil: CONSEIL_PACK });
  /* produits à l'unité : entrées, plats, accompagnements et desserts pour le nombre d'invités (server/composer.js), dans ce qui
     reste du budget une fois les éléments demandés comptés ; si rien ne tient, on laisse de côté les derniers éléments */
  let menu = null;
  if (type === 'unite') {
    const P = produitsSpe(c, spe).filter(p => (!sansPorc || !avecPorc(p)) && !(carte && rangementDe(p) === 'fromages'));
    /* carte : le fromage (une assiette par invité, le moins cher de la carte) est compté à part, entre le plat et le dessert */
    const fr = fromage ? produitsSpe(c, spe).filter(p => rangementDe(p) === 'fromages' && p.statut !== 'masque' && p.prixCents > 0).sort((a, b) => a.prixCents - b.prixCents)[0] : null;
    const qFr = fr ? Math.max(fr.min || 1, invites) : 0, coutFr = fr ? qFr * fr.prixCents : 0;
    const compo = fb => {
      const m = composer(c, { produits: P, invites, budgetCents: fb ? Math.max(1, fb - coutFr) : 0, budgetTotal: true, essai, sansPack: dejaPack, priorites: PRIORITES[spe] || {}, sansDessert, sansEntree, seulesEntrees,
        ingredient: ingredientDe, ...(carte ? { sortes: { ...SORTES_CARTE, plats: invites >= CARTE_DEUX_PLATS ? 2 : 1 }, genereux: false, familles: FAMILLES_CARTE } : { sortes: { ...sortesDe(invites), plats: Math.max(2, sortesDe(invites).plats), desserts: Math.max(2, sortesDe(invites).desserts) }, familles: FAMILLES_SPE }) });
      if (fr) {
        const i = m.lignes.findIndex(l => l.cours === 'desserts' || l.cours === 'pack');
        m.lignes.splice(i < 0 ? m.lignes.length : i, 0, { cours: 'fromages', coursNom: 'Fromage', slug: fr.slug, titre: fr.titre, rubrique: fr.rubrique, unite: fr.unite, min: fr.min || 1, prixCents: fr.prixCents, qte: qFr, totalCents: coutFr, photo: fr.photos?.[0]?.src || '', href: `/${fr.rubrique}/${fr.slug}` });
        m.totalCents += coutFr;
        /* le message « budget un peu juste » de composer() ne comptait pas le fromage : on le refait sur le total */
        m.messages = m.messages.filter(x => !/^Votre budget est un peu juste/.test(x));
        m.parPersonne = Math.round(m.totalCents / invites);
        if (fb && m.totalCents > fb * MARGE_BUDGET) m.messages.unshift(`Votre budget est un peu juste pour ${invites} invités : notre proposition la plus économique revient à ${eu(m.parPersonne)} TTC par personne.`);
      }
      return m;
    };
    if (budget) {
      for (let k = extras.length; k >= 0 && !menu; k--) {
        const fb = budget - extras.slice(0, k).reduce((t, e) => t + somme(e.lignes), 0);
        if (fb <= 0) continue;
        const m = compo(fb);
        if (m.lignes.length && m.totalCents <= fb * MARGE_BUDGET) { menu = m; gardes = k; }
      }
      if (!menu) { menu = compo(budget); gardes = 0; }
    } else menu = compo(0);
  }
  if (type === 'unite') { /* fait ci-dessus */ } else if (budget) {
    /* nourriture d'abord, et viser le budget au plus près (Jean-Luc, 2026-11-29) : pour chaque formule qui laisse la place
       aux éléments demandés, on complète avec des plateaux à partager jusqu'au budget (5 % au-dessus au plus) ;
       on garde la proposition la plus proche du budget, de préférence au-dessus plutôt qu'en dessous.
       Si rien ne tient, on laisse de côté les derniers éléments (options, puis personnel, vin, boissons) et on les nomme. */
    for (let k = extras.length; k >= 0 && !f; k--) {
      const cout = extras.slice(0, k).reduce((t, e) => t + somme(e.lignes), 0);
      const L = F.filter(p => coutF(p) + cout <= budget * MARGE_BUDGET).map(p => {
        let comp = [], reste = budget - coutF(p) - cout;
        if (k === extras.length) {
          const avecPack = lignePack && reste > 0 && pk.cout <= reste + budget * (MARGE_BUDGET - 1);
          if (avecPack) reste -= pk.cout;
          comp = [...(avecPack ? [lignePack] : []), ...completer(c, reste, invites, budget * (MARGE_BUDGET - 1) - (reste < 0 ? -reste : 0), spe)];
        }
        const tot = coutF(p) + cout + somme(comp), plateaux = somme(comp.filter(l => l !== lignePack));
        return { p, comp, tot, ecart: (tot >= budget ? tot - budget : (budget - tot) * 3) + plateaux * 0.15 }; /* en dessous compte triple ; la formule passe avant les plateaux ajoutés */
      }).sort((a, b) => spe ? b.p.prixCents - a.p.prixCents : a.ecart - b.ecart); /* spécialité : la formule la plus complète qui tient passe avant les compléments (un plat plutôt que des entrées + des fruits) */
      if (L.length) { const x = L[essai % L.length]; f = x.p; complements = x.comp; gardes = k; }
    }
    if (!f) { f = F.slice().sort((a, b) => a.prixCents - b.prixCents)[0] || null; gardes = 0; }
  } else if (F.length) f = F[essai % F.length];
  const lignes = [];
  if (menu) lignes.push(...menu.lignes.map(l => ({ groupe: l.coursNom, slug: l.slug, titre: l.titre, rubrique: l.rubrique, unite: l.unite, min: l.min, prixCents: l.prixCents, qte: l.qte, photo: l.photo, href: l.href,
    info: l.info || `${eu(l.prixCents)} / ${l.unite || 'unité'}`, ...(l.conseil ? { conseil: l.conseil } : {}) })));
  if (f) {
    const { choix, resume } = choixParDefaut(f);
    const n = type === 'buffet' ? null : pieces(f);
    /* mention claire : apéritif ou dînatoire (Jean-Luc, 2026-11-29) */
    /* formule « apéritif seulement » (Buffet apéro créole, Jean-Luc 2026-12-05) : on dit clairement que ce n'est pas un repas */
    const conseil = f.aperoSeul ? require('./antillais-formules').APERO_CONSEIL : type === 'buffet' ? '' : n != null && n < DINATOIRE_MIN_PIECES
      ? `🥂 Cocktail apéritif (${n} pièces par personne) : idéal avant un repas, ce n’est pas un cocktail dînatoire. Un cocktail dînatoire, qui remplace le repas, compte au minimum 15 à 18 pièces par personne.`
      : `🍽️ Cocktail dînatoire${n ? ` (${n} pièces par personne)` : ''} : il remplace le repas (au minimum 15 à 18 pièces par personne).`;
    lignes.push(ligne(f, qteF(f), type === 'buffet' ? (spe ? `Votre buffet ${cuisine}` : 'Votre buffet') : moment === 'aperitif' ? 'Votre cocktail apéritif' : 'Votre cocktail dînatoire', { choix, resume, conseil, info: `${eu(f.prixCents)} / personne${n ? ` · ${n} pièces par personne` : ''}${f.min > invites ? ` · ${f.min} personnes minimum` : ''}${resume ? ' · ' + resume : ''}` }));
  }
  extras.forEach(e => lignes.push(...e.lignes));
  lignes.push(...complements);

  /* 3. le budget : on nomme ce qu'il ne couvre pas */
  if (menu) {
    messages.push(...menu.messages);
    const food = menu.lignes.filter(l => l.cours !== 'pack').reduce((t, l) => t + l.totalCents, 0);
    if (budget && food <= budget * MARGE_BUDGET) {
      const manque = extras.slice(gardes).map(e => e.nom);
      if (manque.length) messages.push(`Votre budget couvre la nourriture, mais il est insuffisant pour ${liste(manque)} : il manque ${eu(food + coutExtras - budget)} TTC. Vous pouvez retirer un élément ci-dessous (×) ou ajuster votre budget.`);
    } else if (budget && extras.length) messages.push(`Les autres éléments demandés (${extras.map(e => e.nom).join(', ')}) s’ajoutent à ce montant.`);
  }
  if (budget && f) {
    const food = coutF(f);
    if (food > budget * MARGE_BUDGET) {
      messages.push(`Votre budget est insuffisant pour la nourriture : notre ${nomType} le plus économique revient à ${eu(food)} TTC pour ${invites} invités (${eu(f.prixCents)} par personne).`);
      /* spécialité : les produits à l'unité se composent selon le budget (Jean-Luc, 2026-11-29 : plus que 2 buffets antillais) */
      if (spe) { const E = MOT_ENTREE[spe] || 'Entrée'; messages.push(`Choisissez plutôt « ${E} + plat », « Plat + dessert » ou « ${E}, plat, dessert » à l’unité : nous composons votre menu selon votre budget.`); }
      if (extras.length) messages.push(`Les autres éléments demandés (${extras.map(e => e.nom).join(', ')}) s’ajoutent à ce montant.`);
    } else {
      const manque = extras.slice(gardes).map(e => e.nom);
      if (manque.length) {
        const total = food + coutExtras;
        messages.push(`Votre budget couvre la nourriture, mais il est insuffisant pour ${liste(manque)} : il manque ${eu(total - budget)} TTC. Vous pouvez retirer un élément ci-dessous (×) ou ajuster votre budget.`);
      }
    }
  }
  /* spécialité, petit budget : la formule ne couvre pas entrée + plat + dessert ; on le dit en une phrase (Jean-Luc, 2026-11-29) */
  if (f?.aperoSeul) { const R = F.filter(p => !p.aperoSeul).sort((a, b) => a.prixCents - b.prixCents).slice(0, 2).map(p => `« ${String(p.titre || '').split(/\s+[—·]\s+/)[0]} » (${eu(p.prixCents)} / personne)`);
    messages.push(`Attention : cette formule est un apéritif, pas un repas ni un cocktail dînatoire. Avec ${pieces(f) || 9} pièces par personne, vos invités ne seront pas rassasiés.${R.length ? ` Pour un repas, choisissez plutôt ${R.join(" ou ")}, ou ajoutez un plat.` : ' Pour un repas, ajoutez un plat.'}`); }
  else if (spe && type === 'buffet' && budget && f && coutF(f) <= budget * MARGE_BUDGET) {
    const t = String(f.titre || ''), ajout = complements.map(l => rangementDe(c.bySlug.get(l.slug) || l));
    const a = { entree: /entr[ée]e/i.test(t) && !/plat seul/i.test(t), plat: /plat/i.test(t), dessert: /dessert/i.test(t) && !/ ou /i.test(t) };
    if (/ ou /i.test(t)) a.entree = false; /* « entrée + plat OU plat + dessert » : deux services sur trois */
    if (ajout.includes('entrees')) a.entree = true;
    if (ajout.includes('desserts') || ajout.includes('corbeilles')) a.dessert = true;
    const manque = [['entree', 'l’entrée'], ['plat', 'le plat'], ['dessert', 'le dessert']].filter(([k]) => !a[k]).map(([, x]) => x);
    if (/ ou /i.test(t) && manque.length === 2) messages.push('Votre budget couvre deux services sur trois (entrée + plat ou plat + dessert) : ajoutez le troisième ici, ou précisez-le dans votre demande de devis.');
    else if (manque.length) messages.push(`Votre budget est trop juste pour un repas complet : ajoutez ${liste(manque)} ici, ou précisez-le dans votre demande de devis.`);
  }
  if (!f && !menu?.lignes.length) messages.push('Aucune formule ne correspond pour le moment : appelez-nous, nous composons votre réception sur mesure.');
  const totalCents = somme(lignes);
  return { type, invites, budgetCents: budget, budgetPersCents: budget ? Math.round(budget / invites) : 0, lignes, totalCents, parPersonne: Math.round(totalCents / invites), messages,
    moment, spe, titre: `Votre ${nomType} pour ${invites} invités`, note: `${nomType.charAt(0).toUpperCase() + nomType.slice(1)}${spe ? '' : ' français'} composé pour ${invites} invités` };
}
const liste = L => L.length < 2 ? L.join('') : L.slice(0, -1).join(', ') + ' et ' + L[L.length - 1];

module.exports = { MOT_ENTREE, BIERE_SPE, BIERE_NOM, ORDRE_CHOIX, CARTE, AVEC_ASSORTIMENT, AVEC_SANS_PORC, avecPorc, AVEC_PLANTEUR, PLANTEUR_INVITES_PAR_LITRE, composerFrancais, produitsSpe, options, pieces, DINATOIRE_MIN_PIECES, formules, SOFTS_PAR_PERSONNE, BIERE_INVITES_PAR_CANETTE, VIN_INVITES_PAR_BOUTEILLE, VINS, INVITES_PAR_SERVEUR, HEURES_PERSONNEL };
