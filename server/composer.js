'use strict';
/* « Nous composons votre buffet végétarien ou végan » (Jean-Luc, 2026-11-29).
   Sur la page Produits végétariens et véganes, le client choisit végan ou végétarien, une spécialité (ou un mélange),
   son nombre d'invités et son budget ; on lui propose aussitôt un buffet équilibré tiré du catalogue :
   entrées, plats, riz / pains / féculents, desserts. Calcul sans IA (immédiat, gratuit, toujours le même pour les
   mêmes réponses, bouton « Une autre proposition » pour varier). Le client ajoute le tout à sa sélection, la modifie,
   puis envoie sa demande de devis : l'équipe valide avec lui comme pour toute demande.
   Règles : minimum de chaque produit respecté (5 pièces / portions), 10 invités minimum, budget TTC respecté
   autant que possible (sinon on le dit, avec le budget minimum conseillé). */
const { rangementDe } = require('./seed');
const VEG = require('./vegetarien');

const SPECIALITES = [
  ['', 'Un mélange de nos spécialités'],
  ['buffet-indien', 'Indienne'],
  ['buffet-libanais', 'Libanaise'],
  ['buffet-chinois', 'Chinoise'],
  ['buffet-africain', 'Africaine'],
  ['buffet-antillais', 'Antillaise'],
  ['carte-magnolia', 'Française'],
];
const COURS = [['entrees', 'Entrées'], ['plats', 'Plats'], ['feculents', 'Riz, pains et féculents'], ['desserts', 'Desserts']];
/* riz, pains, semoules… : servis avec les plats ; les autres accompagnements (gratins, légumes sautés) sont des plats */
const FECULENT = /^(riz|nouilles|naan|cheese naan|kashmiri naan|paratha|masala kulcha|tandoori roti|boulghour|attiéké|attieke|foutou|placali|ablo|alloco)/i;
/* ce qu'un invité mange dans chaque cours, au total (réparti entre les produits choisis) */
const PAR_INVITE = { portion: { entrees: 1, plats: 1, feculents: 1, desserts: 1 }, piece: { entrees: 3, plats: 1, feculents: 1, desserts: 2 } };
const MIN_INVITES = 10;

function coursDe(p, accompagnements = false) {
  const r = rangementDe(p);
  if (accompagnements && r === 'accompagnements') return 'feculents';
  if (r === 'entrees' || r === 'mezzes-froids' || r === 'mezzes-chauds') return 'entrees';
  if (r === 'plats') return 'plats';
  if (r === 'accompagnements') return FECULENT.test(String(p.titre || '').trim()) ? 'feculents' : 'plats';
  if (r === 'desserts' || r === 'fromages') return 'desserts';
  return '';
}
/* « pièce » au-delà de 3 € (desserts libanais) : c'est en fait une part, une par invité */
const unitePiece = p => /pi[èe]ce/i.test(p.unite || '') && (p.prixCents || 0) < 300;
/* « personne » : La carte Magnolia (une assiette par invité) */
const uniteOk = p => /^(portion|pi[èe]ce|personne)s?$/i.test(String(p.unite || '').trim());
/* gâteau « de 10 parts » (Buffet antillais) : un gâteau pour 10 invités ; prix comparé à la part */
function parts(p) { const m = `${p.titre || ''} ${p.unite || ''}`.match(/(\d{1,2})\s*parts/i); return m && +m[1] > 1 ? +m[1] : 1; }
const pu = p => (p.prixCents || 0) / parts(p);

/* nombre de produits différents par cours, selon le nombre d'invités */
function sortes(invites) {
  if (invites <= 15) return { entrees: 2, plats: 2, feculents: 1, desserts: 1 };
  if (invites <= 40) return { entrees: 3, plats: 2, feculents: 1, desserts: 2 };
  if (invites <= 80) return { entrees: 4, plats: 3, feculents: 2, desserts: 2 };
  return { entrees: 5, plats: 3, feculents: 2, desserts: 3 };
}

function candidats(c, regime, specs) {
  const L = (c.byRub.get(VEG.SLUG) || []).filter(p => p.statut !== 'masque' && p.prixCents > 0 && uniteOk(p) && coursDe(p)
    && (regime === 'vegan' ? p.regime === 'vegan' : p.regime === 'vegan' || p.regime === 'vegetarien')
    && (!specs.length || specs.includes(p.sous || p.rubrique) || (p.autresSous || []).some(x => specs.includes(x))));
  return L.sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
}

/* quantité d'un produit : part de l'invité × invités ÷ nombre de produits du cours, jamais sous le minimum */
/* gen : quantités plus généreuses pour approcher le budget du client (Jean-Luc, 2026-11-29) */
function quantite(p, cours, invites, k, gen = 1) {
  const r = PAR_INVITE[unitePiece(p) ? 'piece' : 'portion'][cours] * gen;
  return Math.max(p.min || 1, Math.ceil(r * invites / k / parts(p)));
}
/* Viser le budget au plus près (Jean-Luc, 2026-11-29) : jamais nettement en dessous ; si on ne tombe pas pile,
   plutôt légèrement au-dessus (5 % au plus) qu'en dessous. Commun aux deux compositeurs. */
const MARGE_BUDGET = 1.05;
/* Sous le budget, on ajoute d'abord le Petit pack traiteur (Jean-Luc, 2026-11-29) : peu cher et presque indispensable
   (vaisselle, verres, couverts, serviettes, matériel de buffet). Retirable par le client. */
const SLUG_PACK = 'petit-pack-traiteur-eco-responsable';
const CONSEIL_PACK = '✨ Presque indispensable : assiettes, verres, couverts, serviettes et matériel de buffet sont prévus. Vos invités se servent en toute simplicité, le buffet est impeccable et vous profitez pleinement de votre réception. Retirez-le si vous préférez.';
function packConseille(c, invites) {
  const ok = p => p && p.statut !== 'masque' && p.prixCents > 0;
  const p = [c.bySlug?.get(SLUG_PACK), ...(c.byRub?.get('indispensables') || []).filter(x => /petit pack traiteur/i.test(x.titre || ''))].find(ok);
  if (!p) return null;
  const qte = Math.max(p.min || 1, /personne/i.test(p.unite || '') ? invites : 1);
  return { p, qte, cout: qte * p.prixCents };
}

/* choix de départ : la carte dans l'ordre du chef, en tournant d'un cran à chaque « autre proposition » ;
   en mélange, on alterne les spécialités pour la variété */
function depart(liste, k, essai, melange) {
  if (!liste.length) return [];
  let L = liste;
  if (melange) {
    const parSpe = new Map();
    for (const p of liste) { const s = p.sous || p.rubrique || ''; if (!parSpe.has(s)) parSpe.set(s, []); parSpe.get(s).push(p); }
    const rang = s => { const i = SPECIALITES.findIndex(([x]) => x === s); return i < 0 ? 99 : i; };
    const files = [...parSpe.entries()].sort((a, b) => rang(a[0]) - rang(b[0])).map(e => e[1]); L = [];
    for (let i = 0; L.length < liste.length; i++) for (const f of files) if (f[i]) L.push(f[i]);
  }
  const dec = (essai * Math.max(1, k)) % L.length;
  return [...L.slice(dec), ...L.slice(0, dec)].slice(0, k);
}

/* produits : liste imposée (compositeur d'une spécialité, ex. Buffet antillais « produits à l'unité ») : pas de filtre
   végétarien, les accompagnements sont servis comme accompagnements ; sansPack : le client a déjà pris un pack */
function composer(c, { regime = 'vegetarien', specialite = '', invites = 20, budgetCents = 0, budgetTotal = false, essai = 0, produits = null, sansPack = false, priorites = {}, sansDessert = false, sansEntree = false, seulesEntrees = false, sortes: sortesImposees = null, genereux = true, familles = {}, ingredient = null } = {}) {
  regime = regime === 'vegan' ? 'vegan' : 'vegetarien';
  /* une ou plusieurs spécialités (Jean-Luc, 2026-11-29) : « indien,libanais » ; aucune = toutes */
  const specs = [...new Set(String(specialite || '').split(',').map(x => x.trim()).filter(x => x && SPECIALITES.some(([s]) => s === x)))];
  invites = Math.max(MIN_INVITES, Math.min(1000, Math.round(+invites || 0)));
  essai = Math.max(0, Math.min(50, Math.round(+essai || 0)));
  const budgetPers = budgetCents > 0 ? (budgetTotal ? budgetCents / invites : budgetCents) : 0;
  const tous = produits
    ? produits.filter(p => p.statut !== 'masque' && p.prixCents > 0 && (uniteOk(p) || parts(p) > 1) && coursDe(p, true)) /* ordre donné par l'appelant */
    : candidats(c, regime, specs);
  const cours = p => coursDe(p, !!produits), seul = !!produits || specs.length === 1;
  /* « Une autre proposition » : à chaque essai, la carte est mélangée autrement (tirage fixe pour un même essai), pour que les
     choix ET les remplacements faits pour tenir le budget changent vraiment (Jean-Luc, 2026-11-29 : « ça reste bloqué ») */
  let graine = essai * 7919 + 17;
  const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
  const melanger = L => { L = L.slice(); if (!essai) return L; for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
  const parCours = Object.fromEntries(COURS.map(([k]) => [k, melanger(tous.filter(p => cours(p) === k))]));
  /* produits à proposer en premier, dans cet ordre (ex. antillais : colombo de poulet, puis cuisse de poulet boucané) ;
     le premier est « gardé » : jamais remplacé pour tenir ou approcher le budget (Jean-Luc, 2026-11-29 : meilleure marge) */
  const gardes = new Set(), enTete = new Set(), pris = new Set(); /* enTete : jamais remplacés par un produit plus cher (le budget sert à autre chose) */
  /* priorites[cours] : liste (le 1er toujours, les autres seulement sur la 1re proposition)
     ou { toujours: [...], ensuite: [...] } (Jean-Luc, 2026-11-30 : boudin, accras et samoussas toujours en entrée) */
  for (const [k, v] of Object.entries(priorites || {})) {
    if (!parCours[k]) continue;
    const toujours = Array.isArray(v) ? v.slice(0, 1) : v.toujours || [], ensuite = Array.isArray(v) ? v.slice(1) : v.ensuite || [];
    /* parmi les produits qui répondent (ex. « samoussa »), de préférence un ingrédient pas encore pris (pas un samoussa au poulet avec le colombo de poulet) */
    const trouve = L => L.map(re => { const C = parCours[k].filter(p => re.test(p.titre || '')); const x = C.find(p => !ingredient || !ingredient(p) || !pris.has(ingredient(p))) || C[0]; if (x && ingredient && ingredient(x)) pris.add(ingredient(x)); return x; }).filter(Boolean);
    const t = trouve(toujours), e = essai ? [] : trouve(ensuite); /* « Une autre proposition » : seuls les « toujours » restent en tête */
    parCours[k] = [...new Set([...t, ...e, ...parCours[k]])];
    t.forEach(p => gardes.add(p));
    [...t, ...e].forEach(p => enTete.add(p));
  }
  /* sortesImposees : La carte Magnolia, repas à l'assiette = une entrée, un plat, un dessert pour tous (2026-11-30) */
  const K = sortesImposees || sortes(invites);
  const choix = {};
  /* services retirés par le client : « Entrées en assortiment », « Plat + dessert », « Entrée + plat » (Jean-Luc 2026-11-30) */
  const retire = k => (seulesEntrees && k !== 'entrees') || (sansEntree && k === 'entrees') || (sansDessert && k === 'desserts');
  /* familles[cours] : un produit de chaque famille (carte Magnolia : un poisson ET une viande ; spécialités : fruits de mer ET
     viande), dans l'ordre donné par familles[cours].ordre s'il existe. ingredient(p) : ingrédient principal (crevette, porc…) :
     jamais deux fois le même entre les entrées et les plats d'un menu (Jean-Luc 2026-11-30 : « 3 fois de la crevette ») */
  const famDe = k => familles[k] ? (familles[k].de || familles[k]) : null;
  const VARIES = new Set(['entrees', 'plats']);
  const ingr = p => (ingredient && ingredient(p)) || '';
  const utilises = (sauf) => new Set(['entrees', 'plats'].flatMap(k => (choix[k] || []).filter(x => x !== sauf).map(ingr)).filter(Boolean));
  const libre = (k, x, sauf) => !ingredient || !VARIES.has(k) || !ingr(x) || !utilises(sauf).has(ingr(x));
  for (const [k] of COURS) {
    const n = retire(k) ? 0 : Math.min(K[k], parCours[k].length);
    choix[k] = [];
    if (!n) continue;
    const fam = famDe(k);
    if (!ingredient && !fam) { choix[k] = depart(parCours[k], n, 0, !seul); continue; }
    const prend = x => { if (choix[k].length < n && !choix[k].includes(x)) choix[k].push(x); };
    /* les produits demandés par Jean-Luc (priorites : colombo de poulet puis cuisse boucanée, boudin, accras…) passent avant la variété */
    for (const x of parCours[k]) if (enTete.has(x)) prend(x);
    if (fam && n >= 2) {
      const ordre = familles[k].ordre || [];
      const F = [...new Set([...ordre, ...parCours[k].map(fam)])];
      for (const f of F) { if (choix[k].some(y => fam(y) === f)) continue; const x = parCours[k].find(y => fam(y) === f && libre(k, y)); if (x) prend(x); }
    }
    for (const x of parCours[k]) if (libre(k, x)) prend(x);
    for (const x of parCours[k]) prend(x); /* pas assez de produits différents : on complète quand même */
  }
  /* un remplaçant garde la famille du produit remplacé (poisson pour poisson, viande pour viande) et n'apporte pas un ingrédient déjà servi */
  const memeFam = (k, a, b) => (!famDe(k) || famDe(k)(a) === famDe(k)(b)) && libre(k, a, b);
  let gen = 1, pack = null;
  const coutPers = () => (COURS.reduce((t, [k]) => t + choix[k].reduce((s, p) => s + quantite(p, k, invites, choix[k].length, gen) * p.prixCents, 0), 0) + (pack ? pack.cout : 0)) / invites;
  /* au-dessus du budget : on remplace le produit le plus cher par le moins cher encore libre du même cours */
  const messages = [];
  if (budgetPers) {
    for (let tour = 0; tour < 60 && coutPers() > budgetPers; tour++) {
      let mieux = null;
      for (const [k] of COURS) for (const p of choix[k]) {
        if (gardes.has(p)) continue;
        /* plusieurs spécialités : on remplace d'abord par un produit de la même spécialité, pour garder le mélange équilibré */
        const moins = parCours[k].filter(x => !choix[k].includes(x) && memeFam(k, x, p) && pu(x) < pu(p)).sort((a, b) => pu(a) - pu(b));
        const q = moins.find(x => x.sous === p.sous) || moins[0];
        if (q && (!mieux || pu(p) - pu(q) > mieux.gain)) mieux = { k, p, q, gain: pu(p) - pu(q) };
      }
      if (!mieux) break;
      choix[mieux.k] = choix[mieux.k].map(x => x === mieux.p ? mieux.q : x);
    }
    /* toujours trop cher : un seul dessert, le moins cher, puis plus de dessert du tout */
    /* spécialité à l'unité : entrée, plat ET dessert, toujours (Jean-Luc, 2026-11-29) ; on garde au moins un dessert */
    if (coutPers() > budgetPers && choix.desserts.length > 1) choix.desserts = [parCours.desserts.slice().sort((a, b) => pu(a) - pu(b))[0]];
    if (coutPers() > budgetPers && choix.desserts.length && !produits) {
      choix.desserts = [];
      /* sans dessert il reste de la marge ? on remet le dessert le moins cher, en remplaçant d'abord les autres cours par les moins chers */
      const moinsCher = parCours.desserts.slice().sort((a, b) => pu(a) - pu(b))[0];
      if (moinsCher) { choix.desserts = [moinsCher]; if (coutPers() > budgetPers) choix.desserts = []; }
      if (!choix.desserts.length) messages.push('Pour tenir votre budget, nous avons retiré les desserts : ajoutez-en depuis la page si vous le souhaitez.');
    }
    /* en dessous du budget : d'abord le Petit pack traiteur, s'il tient (5 % au-dessus au plus) */
    const pk = coutPers() < budgetPers && !sansPack ? packConseille(c, invites) : null;
    if (pk) { pack = pk; if (coutPers() > budgetPers * MARGE_BUDGET) pack = null; }
    /* en dessous du budget : on remonte vers les produits préférés du chef (ordre de la carte), 5 % au-dessus au plus */
    for (let tour = 0; tour < 40 && coutPers() < budgetPers; tour++) {
      let fait = false;
      for (const [k] of COURS) {
        for (const p of choix[k].slice().sort((a, b) => pu(a) - pu(b))) {
          if (gardes.has(p) || enTete.has(p)) continue;
          const ok = parCours[k].filter(x => !choix[k].includes(x) && memeFam(k, x, p) && pu(x) > pu(p) && (() => { const av = choix[k]; choix[k] = av.map(y => y === p ? x : y); const r = coutPers() <= budgetPers * MARGE_BUDGET; choix[k] = av; return r; })());
          const q = ok.find(x => x.sous === p.sous) || (seul ? ok[0] : null);
          if (q) { choix[k] = choix[k].map(y => y === p ? q : y); fait = true; break; }
        }
        if (fait) break;
      }
      if (!fait) break;
    }
    /* toujours en dessous : des quantités plus généreuses (jusqu'à + 50 %), sans dépasser le budget de plus de 5 % */
    while (genereux && coutPers() < budgetPers && gen < 1.5) {
      gen = Math.round((gen + 0.05) * 100) / 100;
      if (coutPers() > budgetPers * MARGE_BUDGET) { gen = Math.round((gen - 0.05) * 100) / 100; break; }
    }
    if (gen > 1) messages.push('Pour profiter pleinement de votre budget, nous avons prévu des quantités plus généreuses : ajustez-les à votre goût.');
  }
  const lignes = [];
  for (const [k, t0] of COURS) for (const p of choix[k]) {
    const t = produits && k === 'feculents' ? 'Accompagnements' : t0;
    const qte = quantite(p, k, invites, choix[k].length, gen);
    lignes.push({ cours: k, coursNom: t, slug: p.slug, titre: p.titre, rubrique: p.rubrique, unite: p.unite, min: p.min || 1, prixCents: p.prixCents, qte, totalCents: qte * p.prixCents, regime: p.regime, photo: p.photos?.[0]?.src || '', href: `/${p.rubrique}/${p.slug}` });
  }
  if (pack) lignes.push({ cours: 'pack', coursNom: 'Pour une réception réussie', slug: pack.p.slug, titre: pack.p.titre, rubrique: pack.p.rubrique, unite: pack.p.unite, min: pack.p.min || 1, prixCents: pack.p.prixCents, qte: pack.qte, totalCents: pack.cout,
    photo: pack.p.photos?.[0]?.src || '', href: `/${pack.p.rubrique}/${pack.p.slug}`, info: `${(pack.p.prixCents / 100).toFixed(2).replace('.', ',')} € TTC / ${pack.p.unite || 'unité'}`, conseil: CONSEIL_PACK });
  const totalCents = lignes.reduce((s, l) => s + l.totalCents, 0);
  const parPersonne = Math.round(totalCents / invites);
  if (budgetPers && parPersonne > budgetPers * MARGE_BUDGET) messages.push(`Votre budget est un peu juste pour ${invites} invités : notre proposition la plus économique revient à ${(parPersonne / 100).toFixed(2).replace('.', ',')} € TTC par personne.`);
  if (!lignes.length) messages.push('Aucun produit ne correspond à ces choix : essayez une autre spécialité.');
  return { regime, specialites: specs, invites, budgetPersCents: Math.round(budgetPers), lignes, totalCents, parPersonne, messages };
}

module.exports = { sortes, MARGE_BUDGET, packConseille, CONSEIL_PACK, SLUG_PACK, composer, SPECIALITES, COURS, coursDe, MIN_INVITES };
