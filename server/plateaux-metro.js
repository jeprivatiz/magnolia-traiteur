'use strict';
/* Plateaux Metro des cocktails et buffets (Jean-Luc, 2026-12-03) — INTERNE, back-office seulement, jamais affiché sur le site.
   « On constitue le petit cocktail avec différents plateaux qu'on achète chez Metro : Mini wraps, Saveurs des régions…
   Une grille dans laquelle je pourrais rentrer le nom des plateaux avec le nombre de pièces, et après tu n'auras plus
   qu'à les ventiler pour que ça corresponde au nombre de personnes. »
   Puis (Jean-Luc, même jour) : « rentrer tous les plateaux une fois, et pour chaque produit cocher les plateaux utilisés ».
   Donc : UNE liste des plateaux Metro (nom + pièces par plateau, document « metro/plateaux ») ; pour chaque formule
   (rubrique Cocktails & buffets, cocktails et buffets végétariens) on coche ses plateaux et, si on le connaît, le nombre
   de pièces par personne (« metroFormules/<slug> »). Une case vide
   « par personne » = le reste des pièces de la formule réparti à parts égales entre ces plateaux.
   Pour N personnes : pièces nécessaires = N × pièces par personne ; plateaux à prendre = arrondi au plateau supérieur.
 Jamais écrasé par l'enregistrement de la fiche produit. */
const { esc } = require('./util');

const RUBRIQUES = ['cocktails-buffets'];
const RUB_VEG = 'traiteur-vegetarien-vegan';
const MAX_PLATEAUX = 40;

const nombre = v => { if (v === '' || v == null) return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
/* pièces salées : 0 est permis = formule toute sucrée (Jean-Luc, 2026-12-04 : « un buffet tout sucré ») */
const nombre0 = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return v === '' || v == null || !Number.isFinite(n) ? null : n === 0 ? 0 : nombre(n); };
const texte = (v, max = 120) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const titreNet = t => String(t || '').replace(/\*\*/g, '').trim();

/* les formules qui ont une grille : toute la rubrique Cocktails & buffets, et les cocktails / buffets végétariens */
function estFormule(p) {
  if (!p || p.fusionneDans) return false;
  const r = [p.rubrique, ...(p.autresRubriques || [])];
  if (r.some(x => RUBRIQUES.includes(x))) return p.unite !== 'pièce' /* produit à la pièce (mini cassolettes) : pas une formule */ && !/sur mesure/i.test(p.titre || '');
  return r.includes(RUB_VEG) && /cocktail|buffet/i.test(p.titre || '');
}

/* « Petit cocktail Magnolia (18 pièces salées et sucrées) » → 18 */
function piecesDuProduit(p) {
  const desc = [p?.titre, ...(Array.isArray(p?.description) ? p.description : [p?.description]), p?.sousPhoto].filter(Boolean).join(' ');
  const m = /(\d{1,2})\s*pi[eè]ces/i.exec(String(desc).replace(/\*\*/g, ''));
  return m ? +m[1] : null;
}

/* liste de départ des plateaux Metro (exemples donnés par Jean-Luc : Mini wraps, Saveurs des régions, Saveurs végétariennes…).
   Le nombre de pièces des plateaux Metro est INCONNU : valeurs proposées par Claude, marquées « à vérifier ». */
/* type salé / sucré (Jean-Luc, 2026-12-03 : « une rubrique plateau sucré, une rubrique plateau salé ») ; les 2 plateaux sucrés de test
   (gamme de petits fours en boîte de 48) sont des exemples : nom, pièces et prix à vérifier chez Metro */
const DEPART = [
  ['saveurs-regions', 'Saveurs des régions (canapés)', 40, 'sale'],
  ['saveurs-vegetariennes', 'Saveurs végétariennes (canapés)', 40, 'sale'],
  ['mini-wraps', 'Mini wraps', 48, 'sale'],
  ['mini-clubs', 'Mini clubs', 48, 'sale'],
  ['pain-surprise', 'Pain surprise', 48, 'sale'],
  ['petits-fours', 'Petits fours sucrés', 48, 'sucre'],
  ['petits-fours-elegance', 'Petits fours « Élégance »', 48, 'sucre'],
  ['petits-fours-chocolat', 'Petits fours chocolat', 48, 'sucre'],
];
const TYPES = ['sale', 'sucre'];
const SUCRE = /petits?[ -]fours?|sucr|macaron|chocolat|mignardise|dessert|patiss|pâtiss|tartelette|chou|éclair|eclair|verrine sucr/i;
const typeDe = x => TYPES.includes(x?.type) ? x.type : SUCRE.test(x?.nom || '') ? 'sucre' : 'sale';
const DEPART_SUCRES = () => DEPART.filter(d => d[3] === 'sucre' && d[0] !== 'petits-fours').map(([id, nom, pieces, type]) => ({ id, nom, pieces, type, offres: [{ fournisseur: 'Metro', prixCents: null, pieces: null }], retenu: null, aVerifier: true }));
const listeDepart = () => DEPART.map(([id, nom, pieces, type]) => ({ id, nom, pieces, type, offres: [{ fournisseur: 'Metro', prixCents: null, pieces: null }], retenu: null, aVerifier: true }));
/* plusieurs fournisseurs par plateau (Jean-Luc, 2026-12-03 : « Saveurs des régions chez Metro, mais aussi chez Transgourmet… »,
   « le tarif de chaque fournisseur, qu'on puisse savoir quels sont les meilleurs tarifs ») : offres [{ fournisseur, prixCents (achat HT
   du plateau, comme les prix d'achat du catalogue), pieces (si différent) }] ; retenu = n° de l'offre choisie, sinon la moins chère à la pièce */
const piecesOffre = (x, o) => nombre(o?.pieces) ?? nombre(x?.pieces);
const prixPiece = (x, o) => { const p = piecesOffre(x, o); return o?.prixCents != null && p ? o.prixCents / p : null; };
function meilleure(x) {
  let best = -1, v = Infinity;
  (x?.offres || []).forEach((o, i) => { const pp = prixPiece(x, o); if (pp != null && pp < v) { v = pp; best = i; } });
  return best;
}
function offreRetenue(x) {
  const L = x?.offres || [];
  const i = Number.isInteger(x?.retenu) && L[x.retenu] ? x.retenu : meilleure(x) >= 0 ? meilleure(x) : 0;
  return L[i] ? { ...L[i], index: i } : null;
}
/* fournisseurs proposés (Jean-Luc, 2026-12-03 : « on n'a pas que du Metro ») ; on peut en taper un autre */
const FOURNISSEURS = ['Metro', 'DS Distribution', 'Gourmanding', 'Transgourmet', 'Fait maison'];
/* familles de références (Jean-Luc, 2026-12-08 : « ajouter ou relier les références des salades de toutes sortes, cakes, quiches,
   buffets, plateaux et autres composants de chaque menu ») : la liste des plateaux devient la liste de TOUS les composants des menus ;
   « pièces » = portions par unité achetée ou préparée (un saladier de 10 portions, un cake de 12 tranches…) */
const FAMILLES = [['plateau', '🧺 Plateau'], ['salade', '🥗 Salade'], ['cake', '🍞 Cake'], ['verrine', '🍸 Verrine'], ['quiche', '🥧 Quiche / tarte salée'], ['pieces', '🍢 Pièces cocktail'], ['charcuterie', '🧀 Charcuterie / fromage'], ['buffet', '🍽 Buffet / plat'], ['pain', '🥖 Pain'], ['dessert', '🍰 Dessert'], ['autre', '📦 Autre']];
const FAM_IDS = FAMILLES.map(f => f[0]);
const familleDe = x => FAM_IDS.includes(x?.famille) ? x.famille : familleParNom(x?.nom);
const familleParNom = nom => {
  const n = String(nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bsalade|taboul|coleslaw/.test(n)) return 'salade';
  if (/\bcakes?\b/.test(n)) return 'cake';
  if (/verrine/.test(n)) return 'verrine';
  if (/quiche|tarte salee|pissaladiere|feuillete/.test(n)) return 'quiche';
  if (/charcut|fromage|jambon/.test(n)) return 'charcuterie';
  if (/\bpain\b|baguette|focaccia/.test(n) && !/surprise/.test(n)) return 'pain';
  if (/\bbuffet\b/.test(n)) return 'buffet';
  return 'plateau';
};
/* rubriques de la liste (Jean-Luc, 2026-12-10 : « une rubrique où on pourrait afficher que les salades » et « autres produits, les
   verrines, les cakes et tous les autres ») : plateaux et pièces cocktail restent rangés en salé / sucré, la famille décide du reste */
const RUBRIQUES_LISTE = [['sale', 'Plateaux salés'], ['sucre', 'Plateaux sucrés'], ['salade', 'Salades'], ['autre', 'Autres produits']];
const rubriqueDe = x => { const f = familleDe(x); return f === 'salade' ? 'salade' : f === 'plateau' || f === 'pieces' ? typeDe(x) : 'autre'; };
/* rangement unique des références existantes restées « Plateau » alors que leur nom dit salade, verrine, cake, quiche… */
function rangerFamilles(L) {
  const ranges = [];
  const liste = (L || []).map(x => {
    if (x?.famille && x.famille !== 'plateau') return x;
    const f = familleParNom(x?.nom);
    if (!['salade', 'verrine', 'cake', 'quiche'].includes(f)) return x;
    ranges.push({ nom: x.nom, famille: f });
    return { ...x, famille: f };
  });
  return { liste, ranges };
}
/* Petit cocktail Magnolia : 18 pièces = 14 salées (canapés, mini clubs, mini wraps, pain surprise) + 4 sucrées */
const SALEES_DEPART = { 'petit-cocktail-magnolia': 14 };
const FORMULES_DEPART = { 'petit-cocktail-magnolia': [['saveurs-regions', 4], ['saveurs-vegetariennes', 3], ['mini-wraps', 3], ['mini-clubs', 2], ['pain-surprise', 2], ['petits-fours', 4]] };
function depart(p) {
  const cle = Object.keys(FORMULES_DEPART).find(k => String(p?.slug || '').startsWith(k));
  return { piecesParPers: piecesDuProduit(p), piecesSalees: cle ? SALEES_DEPART[cle] ?? null : null, plateaux: cle ? FORMULES_DEPART[cle].map(([id, parPers]) => ({ id, parPers })) : [], prerempli: true };
}

/* allergènes d'un plateau acheté (Jean-Luc, 2026-12-08 : « que le client connaisse exactement les allergènes ») : les 14 cases
   réglementaires ; sansAllergene = « aucun des 14 » ; allergenesAuto = cochés d'après la composition, à vérifier */
const AL = require('./allergenes');
function allergenesDe(x) {
  const allergenes = AL.netteAllergenes(x?.allergenes);
  return { ...(allergenes.length ? { allergenes } : {}), ...(x?.sansAllergene && !allergenes.length ? { sansAllergene: true } : {}), ...(x?.allergenesAuto && allergenes.length ? { allergenesAuto: true } : {}) };
}
/* allergènes d'une formule = ceux de tous ses plateaux cochés (sauf archivés) */
function allergenesFormule(f, liste = []) {
  const parId = new Map((liste || []).map(x => [x.id, x])), v = new Set();
  for (const c of f?.plateaux || []) { const x = parId.get(c.id); if (x && !x.archive) for (const a of x.allergenes || []) v.add(a); }
  return AL.netteAllergenes([...v]);
}
/* pré-remplissage unique : plateaux sans allergènes qui ont une composition ; les autres restent vides (listés à Jean-Luc) */
function preRemplirAllergenes(liste = []) {
  const remplis = [], vides = [];
  const L = (liste || []).map(x => {
    if ((x.allergenes || []).length || x.sansAllergene) return x;
    if (!String(x.composition || '').trim()) { if (!x.archive) vides.push(x.nom); return x; }
    const a = AL.allergenesTexte(x.nom, x.composition);
    if (!a.length) { if (!x.archive) vides.push(x.nom); return x; }
    if (!x.archive) remplis.push(x.nom);
    return { ...x, allergenes: a, allergenesAuto: true };
  });
  return { liste: L, remplis, vides };
}

/* recette habituelle (Jean-Luc, 2026-12-10 : « renseigne tous les allergènes des produits des plateaux et des salades ») :
   quand ni le nom ni la composition ne disent assez, on ajoute les allergènes de la recette classique de ce genre de produit.
   Règle de prudence : dans le doute, on coche ; tout reste « à vérifier » (allergenesAuto). */
const RECETTES = [
  [/\b(canape|canapes|toast|toasts|blini|blinis|club|clubs|sandwich|sandwichs|wrap|wraps|pain surprise|navette|navettes|bagel|bagels|croque|burger|burgers|pain bagnat|tartine|tartines|bruschetta|focaccia)\b/, ['Gluten', 'Œufs', 'Lait', 'Moutarde']],
  [/\b(verrine|verrines)\b/, ['Œufs', 'Lait']],
  [/\b(cake|cakes)\b/, ['Gluten', 'Œufs', 'Lait']],
  [/\b(quiche|quiches|tarte|tartes|tartelette|tartelettes|pissaladiere|feuillete|feuilletes|feuilletee|millefeuille|millefeuilles|mille.feuille|mille.feuilles|bouchee|bouchees|vol.au.vent|gougere|gougeres|chou|choux)\b/, ['Gluten', 'Œufs', 'Lait']],
  [/\b(salade|salades|taboule|coleslaw|crudites)\b(?!.*\bfruits?\b)/, ['Moutarde', 'Sulfites']],
  [/\b(taboule|boulgour|boulghour|semoule|couscous|orzo|pates|penne|coquillettes|farfalle|fusilli|torsades)\b/, ['Gluten']],
  [/\b(pommes de terre|piemontaise|coleslaw|cesar|caesar|oeuf|oeufs|mimosa)\b/, ['Œufs', 'Moutarde']],
  [/\b(cesar|caesar)\b/, ['Gluten', 'Lait', 'Poissons']],
  [/\b(charcuterie|charcuteries|saucisson|chorizo|jambon|terrine|terrines|pate en croute|rillettes)\b/, ['Sulfites']],
  [/\b(pate en croute)\b/, ['Gluten', 'Œufs']],
  [/\b(fromage|fromages|chevre|feta|mozza|mozzarella|burrata|comte|brie|camembert|roquefort)\b/, ['Lait']],
  [/\b(petits? fours?|mignardise|mignardises|macaron|macarons|entremets|patisserie|patisseries|financier|financiers|moelleux|brownie|brownies|eclair|eclairs|douceur|douceurs|dessert|desserts|sucre|sucres)\b/, ['Gluten', 'Œufs', 'Lait', 'Fruits à coque']],
];
const FAMILLE_RECETTE = { plateau: ['Gluten', 'Œufs', 'Lait', 'Moutarde'], pieces: ['Gluten', 'Œufs', 'Lait'], salade: ['Moutarde', 'Sulfites'], cake: ['Gluten', 'Œufs', 'Lait'], verrine: ['Œufs', 'Lait'], quiche: ['Gluten', 'Œufs', 'Lait'], charcuterie: ['Sulfites', 'Lait'], pain: ['Gluten'], dessert: ['Gluten', 'Œufs', 'Lait', 'Fruits à coque'] };
const netAl = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe');
function allergenesRecette(x) {
  const t = netAl([x?.nom, x?.composition].filter(Boolean).join(' · '));
  const v = new Set(AL.allergenesTexte(x?.nom, x?.composition));
  let vu = false;
  for (const [re, L] of RECETTES) if (re.test(t)) { vu = true; L.forEach(a => v.add(a)); }
  if (!vu && !String(x?.composition || '').trim() && !/\bfruits?\b/.test(t)) {
    const f = familleDe(x), base = f === 'plateau' && typeDe(x) === 'sucre' ? FAMILLE_RECETTE.dessert : FAMILLE_RECETTE[f];
    (base || []).forEach(a => v.add(a));
  }
  if (/\bsalades? de fruits\b/.test(t)) v.delete('Moutarde'); /* pas de vinaigrette dans une salade de fruits */
  return AL.ORDRE.filter(a => v.has(a));
}
/* une seule fois : chaque produit sans allergène (ni « aucun des 14 ») reçoit ceux de sa composition, sinon de la recette habituelle ;
   on ne touche JAMAIS un produit déjà coché */
function remplirAllergenesTous(liste = []) {
  const remplis = [], vides = [];
  const L = (liste || []).map(x => {
    if ((x.allergenes || []).length || x.sansAllergene || x.archive) return x;
    const a = allergenesRecette(x);
    if (!a.length) { vides.push(x.nom); return x; }
    remplis.push(`${x.nom} (${a.join(', ')})`);
    return { ...x, allergenes: a, allergenesAuto: true };
  });
  return { liste: L, remplis, vides };
}

const rid = () => 'p' + Math.random().toString(36).slice(2, 9);
/* composition d'un plateau (Jean-Luc, 2026-12-04 : « en cas de rupture de stock, trouver des pièces similaires ») : texte libre, une pièce par ligne */
const composition = v => String(v ?? '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/[\t ]+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 4000);
/* liste des plateaux Metro (ce que le back-office envoie) */
function netteListe(L) {
  const vus = new Set();
  const centimes = v => { if (v === '' || v == null) return null; const n = Math.round(+v); return Number.isFinite(n) && n >= 0 ? n : null; };
  /* ancienne forme (un seul « fournisseur ») reprise comme une offre */
  const offres = x => (Array.isArray(x?.offres) ? x.offres : x?.fournisseur ? [{ fournisseur: x.fournisseur }] : []).slice(0, 12)
    .map(o => ({ fournisseur: texte(o?.fournisseur, 60), prixCents: centimes(o?.prixCents), pieces: nombre(o?.pieces) })).filter(o => o.fournisseur || o.prixCents != null);
  return (Array.isArray(L) ? L : []).slice(0, 200).map(x => ({ id: /^[\w-]{2,40}$/.test(x?.id || '') ? x.id : rid(), nom: texte(x?.nom), type: typeDe(x), famille: familleDe(x), pieces: nombre(x?.pieces), offres: offres(x), retenu: Number.isInteger(x?.retenu) && x.retenu >= 0 ? x.retenu : null, aVerifier: !!x?.aVerifier, ...(composition(x?.composition) ? { composition: composition(x.composition) } : {}), ...allergenesDe(x), ...(x?.archive ? { archive: true } : {}), ...(centimes(x?.venteCents) != null ? { venteCents: centimes(x.venteCents) } : {}) }))
    .filter(x => x.nom && !vus.has(x.id) && vus.add(x.id));
}
/* composition d'une formule : les plateaux cochés (id) et, si on le sait, les pièces par personne de chacun */
function nette(b = {}) {
  const vus = new Set();
  const plateaux = (Array.isArray(b.plateaux) ? b.plateaux : []).slice(0, MAX_PLATEAUX)
    .map(x => ({ id: String(x?.id || '').slice(0, 40), parPers: nombre(x?.parPers) })).filter(x => x.id && !vus.has(x.id) && vus.add(x.id));
  /* masque : formule masquée dans « Vos formules » (Jean-Luc, 2026-12-04), sans rien perdre */
  /* animations sucrées comprises ou au choix dans la formule (Jean-Luc, 2026-12-04 : buffet tout sucré, « 4 animations au choix ») : slugs du catalogue */
  const animations = [...new Set((Array.isArray(b.animations) ? b.animations : []).map(String).filter(s => /^[\w-]{1,160}$/.test(s)))].slice(0, 40);
  /* nombre d'animations retenues par le client (« 4 au choix » = 1 retenue) : sert au coût d'achat (Jean-Luc, 2026-12-04) */
  const animChoix = Math.round(+b.animChoix);
  /* animations salées, choix distinct des sucrées (Jean-Luc, 2026-12-08 : « bar à saumon, bar à foie gras ou bar à huîtres, au choix ») */
  const animationsSalees = [...new Set((Array.isArray(b.animationsSalees) ? b.animationsSalees : []).map(String).filter(s => /^[\w-]{1,160}$/.test(s)))].slice(0, 40);
  const animChoixSalees = Math.round(+b.animChoixSalees);
  return { piecesParPers: nombre(b.piecesParPers), piecesSalees: nombre0(b.piecesSalees), plateaux, ...(animations.length ? { animations } : {}), ...(animChoix >= 2 && animChoix <= 40 ? { animChoix } : {}), ...(animationsSalees.length ? { animationsSalees } : {}), ...(animChoixSalees >= 2 && animChoixSalees <= 40 ? { animChoixSalees } : {}), ...(b.masque ? { masque: true } : {}) };
}
/* formule + liste → grille complète (nom et pièces de chaque plateau coché) */
function grille(f, liste = []) {
  const parId = new Map(liste.map(x => [x.id, x]));
  /* plateau archivé (Jean-Luc, 2026-12-03) : plus proposé ni compté, mais gardé coché dans la formule s'il revient */
  const plateaux = (f?.plateaux || []).map(x => ({ ...parId.get(x.id), parPers: x.parPers })).filter(x => x.nom && !x.archive)
    .map(x => { const o = offreRetenue(x); return { ...x, fournisseur: o?.fournisseur || x.fournisseur || '', pieces: piecesOffre(x, o) }; });
  return { piecesParPers: f?.piecesParPers ?? null, piecesSalees: f?.piecesSalees ?? null, plateaux, aVerifier: plateaux.some(x => x.aVerifier) };
}

/* pièces par personne de chaque plateau : celles tapées, puis le reste de la formule réparti entre les cases vides */
/* salé / sucré (Jean-Luc, 2026-12-03 : « sur les 22 pièces, 16 pièces salées et le reste en sucré ») : si les pièces salées sont
   données, le reste des pièces salées se répartit entre les plateaux salés, et (total − salées) entre les plateaux sucrés */
function parPersonne(g) {
  const L = (g?.plateaux || []).filter(x => x.nom);
  const total = nombre(g?.piecesParPers), salees = nombre0(g?.piecesSalees);
  const groupes = salees != null && total != null ? [['sale', salees], ['sucre', Math.max(0, total - salees)]] : [[null, total]];
  const reste = new Map();
  for (const [t, tot] of groupes) {
    const G = L.filter(x => t == null || typeDe(x) === t);
    const fixes = G.reduce((s2, x) => s2 + (nombre(x.parPers) || 0), 0), vides = G.filter(x => nombre(x.parPers) == null).length;
    reste.set(t, tot != null && vides ? Math.max(0, tot - fixes) / vides : null);
  }
  return L.map(x => { const r = reste.get(groupes.length > 1 ? typeDe(x) : null); return { ...x, type: typeDe(x), pieces: nombre(x.pieces), parPersEff: nombre(x.parPers) ?? (r ? Math.round(r * 100) / 100 : null), reparti: nombre(x.parPers) == null }; });
}

/* pour N personnes : pièces nécessaires et nombre de plateaux (arrondi au plateau supérieur) */
/* règle de Jean-Luc (2026-12-03) : à partir de 100 personnes, on retire 10 % des pièces (« le nombre normal était de 1000 pièces,
   je vous ai mis 900 pièces ») */
const REDUC_SEUIL = 100, REDUC = 0.10;
const reduction = n => (+n || 0) >= REDUC_SEUIL ? REDUC : 0;
function ventiler(g, n) {
  n = Math.max(0, +n || 0);
  const k = 1 - reduction(n);
  return parPersonne(g).map(x => {
    const normal = x.parPersEff != null ? Math.ceil(n * x.parPersEff - 1e-9) : null;
    const besoin = normal != null ? Math.ceil(normal * k - 1e-9) : null;
    const plateaux = besoin != null && x.pieces ? Math.ceil(besoin / x.pieces - 1e-9) : null;
    return { nom: x.nom, type: x.type || typeDe(x), fournisseur: x.fournisseur || '', pieces: x.pieces, parPers: x.parPersEff, reparti: x.reparti, normal, besoin, plateaux, enTrop: plateaux != null ? plateaux * x.pieces - besoin : null };
  });
}

/* bon de préparation : pour chaque formule de la commande (même formule sur deux lignes = additionnée), puis le total par plateau Metro
   (deux formules qui prennent le même plateau = un seul total, arrondi une seule fois) */
const cleFormule = l => l?.produit || l?.formule || ''; /* formule = cocktail venu de Teamleader, relié à une formule du catalogue */
function pourBon(lignes = [], grilles = {}, liste = []) {
  const F = new Map();
  for (const l of lignes || []) {
    const cle = l?.type === 'titre' ? '' : cleFormule(l); if (!cle) continue;
    const g = grilles[cle]; if (!g || !((g.plateaux || []).some(x => x.nom) || (g.animations || []).length || (g.animationsSalees || []).length)) continue;
    const n = +String(l.qteDevis ?? '').replace(',', '.') || 0; if (!n) continue;
    if (!F.has(cle)) F.set(cle, { produit: cle, nom: titreNet(l.designation), n: 0, g });
    F.get(cle).n += n; if (l.formuleAVerifier) F.get(cle).proche = true;
  }
  const aChoisir = (lignes || []).filter(l => l?.formuleAChoisir).map(l => titreNet(l.designation));
  const formules = [...F.values()].map(f => { const lignes = ventiler(f.g, f.n), ok = lignes.filter(x => x.besoin != null);
    return { produit: f.produit, nom: f.nom, n: f.n, ...(f.proche ? { proche: true } : {}), aVerifier: !!f.g.aVerifier, animations: f.g.animations || [], animationsSalees: f.g.animationsSalees || [], lignes, reduction: reduction(f.n), normal: ok.reduce((t, x) => t + x.normal, 0), retenu: ok.reduce((t, x) => t + x.besoin, 0), salees: ok.filter(x => x.type !== 'sucre').reduce((t, x) => t + x.besoin, 0), sucrees: ok.filter(x => x.type === 'sucre').reduce((t, x) => t + x.besoin, 0) }; });
  const T = new Map();
  for (const f of formules) for (const x of f.lignes) {
    const k = (x.fournisseur || '').toLowerCase() + '|' + x.nom.toLowerCase() + '|' + (x.pieces || '');
    if (!T.has(k)) T.set(k, { nom: x.nom, fournisseur: x.fournisseur || '', pieces: x.pieces, besoin: 0, manque: false });
    const t = T.get(k); if (x.besoin == null) t.manque = true; else t.besoin += x.besoin;
  }
  const total = [...T.values()].map(t => ({ ...t, plateaux: !t.manque && t.pieces ? Math.ceil(t.besoin / t.pieces - 1e-9) : null }));
  const parLigne = plateauxParLigne(lignes, grilles, liste);
  return { formules, total, parLigne, aVerifier: formules.some(f => f.aVerifier), ...(aChoisir.length ? { aChoisir } : {}) };
}

/* PLATEAUX SOUS CHAQUE PRODUIT (Jean-Luc, 2026-12-30 : « juste le nom des plateaux, la quantité calculée par rapport au nombre de personnes, le
   carré pour le cocher, et la possibilité de rajouter une observation », comme sur Erplain). Même règle qu'avant : un plateau pris par deux
   formules est arrondi une seule fois, donc la 2e ligne ne compte que ce qui manque (0 = compris dans les plateaux déjà comptés).
   `plateauxBon` de la ligne = { <id du plateau> : { n: quantité tapée à la main, obs: observation } }, propre à ce bon. Copie : pmParLigne (admin.js). */
/* liste des plateaux avec le nombre de pièces de l'offre retenue */
const avecPieces = (liste = []) => liste.map(x => ({ ...x, pieces: nombre(piecesOffre(x, offreRetenue(x))) }));
/* `off` : plateau retiré de ce bon ; `rep` : plateau qui le remplace ('aucun' = pas remplacé), voir remplacants.js. Le remplaçant suit la ligne du
   plateau retiré, avec l'identifiant r_<id> (annotation à lui), et assez de plateaux pour retrouver les pièces retirées. */
function plateauxParLigne(lignes = [], grilles = {}, liste = []) {
  const parId = new Map(avecPieces(liste).map(x => [x.id, x]));
  const tot = new Map(), cum = new Map(), out = new Map(), qte = l => +String(l?.qteDevis ?? '').replace(',', '.') || 0;
  const utiles = (lignes || []).filter(l => l && l.type !== 'titre' && grilles[cleFormule(l)] && qte(l) > 0);
  for (const l of utiles) tot.set(cleFormule(l), (tot.get(cleFormule(l)) || 0) + qte(l));
  for (const l of utiles) {
    const c = cleFormule(l), k = 1 - reduction(tot.get(c)), perso = l.plateauxBon || {};
    out.set(l, parPersonne(grilles[c]).flatMap(x => {
      const besoin = x.parPersEff != null ? Math.ceil(Math.ceil(qte(l) * x.parPersEff - 1e-9) * k - 1e-9) : null, cle = `${(x.fournisseur || '').toLowerCase()}|${x.nom.toLowerCase()}|${x.pieces || ''}`, deja = cum.get(cle) || 0;
      const auto = besoin != null && x.pieces ? Math.ceil((deja + besoin) / x.pieces - 1e-9) - Math.ceil(deja / x.pieces - 1e-9) : null;
      const p = perso[x.id] || {};
      if (p.off) {
        const but = auto && x.pieces ? auto * x.pieces : besoin || 0, r = p.rep && p.rep !== 'aucun' ? parId.get(p.rep) : null, pr = perso['r_' + x.id] || {};
        const L = [{ id: x.id, nom: x.nom, pieces: x.pieces, auto, n: 0, off: true, but, rep: r ? p.rep : p.rep === 'aucun' ? 'aucun' : '', obs: '' }];
        if (r) L.push({ id: 'r_' + x.id, repId: r.id, nom: r.nom, fournisseur: offreRetenue(r)?.fournisseur || r.fournisseur || '', pieces: r.pieces, auto: null, n: r.pieces ? Math.max(1, Math.ceil(but / r.pieces - 1e-9)) : null, remplace: x.nom, allergenes: r.allergenes || [], alInconnus: !(r.allergenes || []).length && !r.sansAllergene, obs: pr.obs || '' });
        return L;
      }
      if (besoin != null) cum.set(cle, deja + besoin);
      const main = p.n !== '' && p.n != null && Number.isFinite(+p.n);
      return { id: x.id, nom: x.nom, pieces: x.pieces, auto, n: main ? +p.n : auto, main, obs: p.obs || '', compris: !main && auto === 0 && besoin > 0 };
    }));
  }
  return out;
}
/* ce que l'écran envoie, nettoyé */
function nettePlateauxBon(v) {
  const o = {};
  for (const [id, x] of Object.entries(v && typeof v === 'object' ? v : {}).slice(0, 80)) {
    if (!/^[\w-]{2,40}$/.test(id)) continue;
    const n = x?.n === '' || x?.n == null ? '' : Math.max(0, Math.min(999, Math.round(+String(x.n).replace(',', '.')) || 0)), obs = String(x?.obs ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const off = x?.off === true, rep = off && /^[\w-]{2,40}$/.test(x?.rep || '') ? x.rep : '';
    if (n !== '' || obs || off) o[id] = { ...(n !== '' ? { n } : {}), ...(obs ? { obs } : {}), ...(off ? { off } : {}), ...(rep ? { rep } : {}) };
  }
  return Object.keys(o).length ? { plateauxBon: o } : {};
}

/* historique des prix (Jean-Luc, 2026-12-04 : « quels prix ont été changés et quand ») : compare l'ancienne et la nouvelle liste,
   offre par offre (même plateau, même fournisseur) ; un plateau ou un fournisseur retiré n'est pas noté, seulement les prix */
function changementsPrix(avant = [], apres = [], { at = new Date().toISOString(), par = '' } = {}) {
  const out = [], cle = f => String(f || '').trim().toLowerCase();
  const A = new Map((avant || []).map(x => [x.id, x]));
  for (const x of apres || []) {
    const v = A.get(x.id), vieilles = v?.offres || [];
    (x.offres || []).forEach((o, j) => {
      const w = vieilles.find(y => cle(y.fournisseur) && cle(y.fournisseur) === cle(o.fournisseur)) || (!cle(o.fournisseur) ? vieilles[j] : null);
      const a = w?.prixCents ?? null, n = o.prixCents ?? null;
      if (a === n || n == null && a == null) return;
      out.push({ at, par, plateauId: x.id, plateau: x.nom || '', fournisseur: o.fournisseur || '', avant: a, apres: n, pieces: nombre(o.pieces) ?? nombre(x.pieces) });
    });
  }
  return out;
}

/* choix « Animation salée » / « Animation sucrée » dans la Prépa de commande (Jean-Luc, 2026-12-08) : pour chaque formule dont la grille
   a des animations cochées, une liste déroulante distincte, sauf si la fiche a déjà son propre groupe d'animations */
function choixAnimations(choix = {}, grilles = {}) {
  const out = { ...choix };
  for (const [slug, g] of Object.entries(grilles || {})) {
    const G = [...(out[slug] || [])], a = t => G.some(x => /animation/i.test(x.groupe) && (t === 'sale' ? /sal[ée]/i.test(x.groupe) : !/sal[ée]/i.test(x.groupe)));
    if ((g.animationsSalees || []).length && !a('sale')) G.push({ groupe: 'Animation salée', options: [...g.animationsSalees] });
    if ((g.animations || []).length && !a('sucre')) G.push({ groupe: 'Animation sucrée', options: [...g.animations] });
    if (G.length) out[slug] = G;
  }
  return out;
}

/* « 1 980 pièces : 1 620 salées + 360 sucrées » (Jean-Luc, 2026-12-08) pour la ligne du produit dans « À préparer » */
const piecesTexte = f => { if (!f?.retenu) return ''; const n = v => v.toLocaleString('fr-FR'); return `${n(f.retenu)} pièces : ${n(f.salees)} salées + ${n(f.sucrees)} sucrées${f.reduction ? ` (−${Math.round(f.reduction * 100)} % à partir de ${REDUC_SEUIL} personnes, au lieu de ${n(f.normal)})` : ''}`; };
/* colonne « Quantité à préparer » (Jean-Luc, 2026-12-09) : le total et la répartition ; la remise de quantité part dans la remarque */
/* PRIX DE VENTE CLIENT d'un plateau acheté (Jean-Luc, 2026-12-14 : « on a bien les prix hors taxes pour les plateaux, mais aucun prix TTC
   pour le client », Barbara ne pouvait pas chiffrer un devis avec des plateaux). Les prix de « Gestion des plateaux » sont des prix
   d'ACHAT HT. Prix client TTC, dans l'ordre :
   1. le prix de vente TTC tapé sur le plateau (champ venteCents, « Prix client TTC » dans Gestion des plateaux) ;
   2. sinon une ESTIMATION tirée des prix du site, jamais d'une marge inventée : prix TTC à la pièce des formules cocktail qui
      utilisent ce plateau (prix TTC par personne ÷ pièces par personne), médiane, × pièces du plateau, arrondi aux 10 c ;
      faute de formule qui le coche, la médiane de toutes les formules. Seulement pour ce qui se compte en pièces (plateaux,
      pièces cocktail, verrines), pas pour une salade ou un cake (portions). */
const TVA_PLATEAUX = 10; /* même taux que les formules cocktail et buffets du catalogue (p.tva ?? 10) */
const FAM_PIECES = ['plateau', 'pieces', 'verrine'];
function prixPieceFormules(formules = []) {
  const M = [];
  for (const f of formules || []) {
    const pp = nombre(f?.compo?.piecesParPers ?? f?.piecesTitre);
    if (f?.prixCents == null || !pp || f.compo?.masque || f.statut === 'masque') continue;
    if (f.unite && !/pers/i.test(f.unite)) continue;
    M.push({ slug: f.slug, titre: titreNet(f.titre), parPieceCents: f.prixCents / pp, ids: new Set((f.compo?.plateaux || []).map(c => c.id)) });
  }
  return M;
}
const mediane = L => { const v = L.slice().sort((a, b) => a - b), m = v.length >> 1; return v.length ? (v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) : null; };
function prixClient(x, formules = [], M = prixPieceFormules(formules)) {
  if (!x) return null;
  if (x.venteCents != null) return { venteCents: x.venteCents, source: 'saisi', tva: TVA_PLATEAUX };
  const o = offreRetenue(x), pieces = piecesOffre(x, o);
  if (!pieces || !FAM_PIECES.includes(familleDe(x))) return null;
  const siens = M.filter(f => f.ids.has(x.id)), base = siens.length ? siens : M;
  const pp = mediane(base.map(f => f.parPieceCents)); if (pp == null) return null;
  return { venteCents: Math.round(pieces * pp / 10) * 10, source: siens.length ? 'formules' : 'toutes', parPieceCents: Math.round(pp), pieces, formules: base.slice(0, 6).map(f => f.titre), tva: TVA_PLATEAUX };
}
const estimations = (liste = [], formules = []) => { const M = prixPieceFormules(formules), out = {}; for (const x of liste || []) { const e = prixClient(x, formules, M); if (e) out[x.id] = e; } return out; };

/* mise à jour PARTIELLE d'un plateau (Barbara, Jean-Luc 2026-12-14) : seulement les cases données ; prix d'achat = offre retenue */
function majPlateau(x, champs = {}) {
  const y = { ...x, offres: (x.offres || []).map(o => ({ ...o })) };
  if (champs.nom != null && texte(champs.nom)) y.nom = texte(champs.nom);
  if (champs.pieces != null) y.pieces = nombre(champs.pieces);
  if ('venteCents' in champs) { const v = champs.venteCents == null || champs.venteCents === '' ? null : Math.round(+champs.venteCents); if (v == null) delete y.venteCents; else if (Number.isFinite(v) && v >= 0) y.venteCents = v; }
  if (champs.achatCents != null && Number.isFinite(+champs.achatCents) && +champs.achatCents >= 0) {
    const o = offreRetenue(y);
    if (o) y.offres[o.index].prixCents = Math.round(+champs.achatCents); else y.offres.push({ fournisseur: texte(champs.fournisseur, 60) || 'Metro', prixCents: Math.round(+champs.achatCents), pieces: null });
  }
  if (champs.archive != null) { if (champs.archive) y.archive = true; else delete y.archive; }
  if (champs.aVerifier != null) y.aVerifier = !!champs.aVerifier;
  return y;
}
module.exports = { avecPieces, cleFormule, plateauxParLigne, nettePlateauxBon, TVA_PLATEAUX, prixClient, prixPieceFormules, estimations, majPlateau, allergenesRecette, remplirAllergenesTous, FAMILLES, familleDe, familleParNom, RUBRIQUES_LISTE, rubriqueDe, rangerFamilles, choixAnimations, allergenesDe, allergenesFormule, preRemplirAllergenes, piecesTexte, changementsPrix, TYPES, typeDe, DEPART_SUCRES, REDUC_SEUIL, REDUC, reduction, FOURNISSEURS, offreRetenue, meilleure, prixPiece, estFormule, piecesDuProduit, listeDepart, depart, netteListe, nette, grille, parPersonne, ventiler, pourBon };
