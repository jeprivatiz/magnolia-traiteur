'use strict';
/* Plateaux repas : grammage du plat et de l'accompagnement (Jean-Luc, 2026-12-03).
   « Pour tous les accompagnements, mets 300 grammes. Et pour tous les plats, 200 grammes. Sauf les plats antillais : 250 grammes. »
   - Composition affichée aux clients (description sous la photo, lignes « - **Plat…** : … ») : le poids est écrit après le plat
     et après l'accompagnement, ex. « colombo de poulet (250 g), et son riz (300 g) ».
   - Plateaux à composer : titres des choix « Votre plat (200 g) », « Votre accompagnement (300 g) ».
   - Plateau du jour : composition habituelle.
   - Fiches techniques (back-office) : grammage des éléments Plat / Accompagnement, quantités des ingrédients recalculées
     en proportion (coût matière mis à jour), bandeau « Estimation à vérifier ».
   Une ligne qu'on ne sait pas découper (texte tapé à la main) n'est pas modifiée : notée dans _migr/plateauxGrammages (autres).
   Une fois. */
const { DU_JOUR_SLUG } = require('./plateaux-repas');
const PDJ = require('./plateau-du-jour');

const RUBRIQUE = 'plateaux-repas';
const ACC = 300;
const platDe = p => (p.origine === 'antillais' || /antillais/i.test(p.titre || '')) ? 250 : 200;
const norm = s => String(s || '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const sansPoids = s => String(s || '').replace(/\s*\(\d+\s*g\)\s*\.?\s*$/i, '').trim();

/* plats servis avec leur accompagnement sur la même ligne : [texte d'avant (sans poids), texte avec {P} = poids du plat] */
const LIGNES = [
  ['suprême de volaille, sauce crème aux champignons, et son flan de légumes', 'suprême de volaille, sauce crème aux champignons ({P}), et son flan de légumes ({A})'],
  ['magret de canard rôti en fines tranches, ou filet de bar, sauce vierge ; jeunes pousses et légumes croquants au sésame', 'magret de canard rôti en fines tranches, ou filet de bar, sauce vierge ({P}) ; jeunes pousses et légumes croquants au sésame ({A})'],
  ['colombo de poulet mijoté aux épices créoles, et son riz', 'colombo de poulet mijoté aux épices créoles ({P}), et son riz ({A})'],
  ['rougail saucisse, saucisses fumées mijotées à la tomate et aux épices, et son riz', 'rougail saucisse, saucisses fumées mijotées à la tomate et aux épices ({P}), et son riz ({A})'],
  ['suprême de volaille, sauce forestière, écrasé de pommes de terre, en barquette qui passe au micro-ondes (2 min)', 'suprême de volaille, sauce forestière ({P}), écrasé de pommes de terre ({A}), en barquette qui passe au micro-ondes (2 min)'],
  ['émincé de poulet rôti, salade croquante et sauce yaourt-citron', 'émincé de poulet rôti ({P}), salade croquante ({A}) et sauce yaourt-citron'],
  ['salade de penne au pesto, légumes grillés et copeaux de parmesan', 'légumes grillés et copeaux de parmesan ({P}), salade de penne au pesto ({A})'],
  ['palak paneer (épinards et fromage frais indien aux épices douces), riz basmati au cumin', 'palak paneer, épinards et fromage frais indien aux épices douces ({P}), riz basmati au cumin ({A})'],
  ['salade de fusilli au pesto, légumes grillés, tomates cerises, feta, roquette et pignons', 'légumes grillés, tomates cerises, feta, roquette et pignons ({P}), salade de fusilli au pesto ({A})'],
  ['colombo de légumes (patate douce, christophine, giraumon, pois chiches) au lait de coco, riz aux haricots rouges et bananes plantain poêlées', 'colombo de légumes (patate douce, christophine, giraumon, pois chiches) au lait de coco ({P}), riz aux haricots rouges et bananes plantain poêlées ({A})'],
  ['quiche aux légumes du soleil (part de 150 g), salade de lentilles vertes aux petits légumes', 'quiche aux légumes du soleil ({P}), salade de lentilles vertes aux petits légumes ({A})'],
  ['4 falafels, 2 feuilles de vigne au riz, salade de boulgour à la tomate, sauce tahiné et crudités', '4 falafels et 2 feuilles de vigne au riz ({P}), salade de boulgour à la tomate ({A}), sauce tahiné et crudités'],
  ['tofu sauté aux légumes croquants et champignons noirs, sauce soja-gingembre, riz parfumé', 'tofu sauté aux légumes croquants et champignons noirs, sauce soja-gingembre ({P}), riz parfumé ({A})'],
];
const remplir = (t, plat) => t.replace('{P}', plat + ' g').replace('{A}', ACC + ' g');
/* « riz au safran ou cheese naan » : le poids après chaque accompagnement servi au poids, pas après un pain (naan) */
function avecPoidsAcc(t) {
  if (!/naan|\bpain\b/i.test(t)) return `${t} (${ACC} g)`;
  return t.split(/(\s+ou\s+|,\s+)/).map(x => /^(\s+ou\s+|,\s+)$/.test(x) || /naan|\bpain\b/i.test(x) ? x : `${x} (${ACC} g)`).join('');
}
const LIGNE_RE = /^([-•]\s*\*\*)([^*]+)(\*\*\s*:\s*)(.+)$/;

/* une ligne de composition → { ligne, combine } ; null = rien à faire ; { autre } = pas su la découper */
function ligneAvecPoids(l, plat) {
  const r = ligneAvecPoids1(l, plat);
  return r?.ligne === String(l).trim() ? null : r;
}
function ligneAvecPoids1(l, plat) {
  const m = LIGNE_RE.exec(String(l).trim());
  if (!m) return null;
  const titre = m[2].trim();
  const estPlat = /^plat\b/i.test(titre), estAcc = /^accompagnement/i.test(titre);
  if (!estPlat && !estAcc) return null;
  const corps = sansPoids(m[4]);
  const connu = LIGNES.find(([a]) => norm(a) === norm(corps));
  if (estPlat && connu) return { ligne: m[1] + titre + m[3] + remplir(connu[1], plat), combine: true };
  if (/\(\d+ g\)/.test(corps)) return null; /* déjà un poids au milieu de la ligne : déjà fait ou tapé à la main */
  /* « Plat au choix » / « Accompagnement » : une seule chose sur la ligne → le poids à la fin */
  if (estAcc) return { ligne: m[1] + titre + m[3] + avecPoidsAcc(corps), combine: false };
  if (/choix/i.test(titre)) return { ligne: m[1] + titre + m[3] + corps + ` (${estAcc ? ACC : plat} g)`, combine: false };
  return { autre: String(l).trim() };
}

const estPlateau = p => !!p && (p.rubrique === RUBRIQUE || (p.autresRubriques || []).includes(RUBRIQUE)) && /plateau/i.test(p.unite || '') && !p.fusionneDans;
const groupeType = g => /^plat$/i.test(g.id || '') || /^(votre|vos)?\s*plat\b/i.test(g.titre || '') ? 'plat' : /^accompagnement$/i.test(g.id || '') || /accompagnement/i.test(g.titre || '') ? 'acc' : null;

/* nouvelle fiche produit (ou null si rien ne change) */
function produitAvecPoids(p) {
  if (!estPlateau(p)) return null;
  const plat = platDe(p), autres = [];
  let change = false, combine = false;
  const sp = Array.isArray(p.sousPhoto) ? p.sousPhoto.slice() : null;
  if (sp) {
    for (let i = 0; i < sp.length; i++) {
      const r = ligneAvecPoids(sp[i], plat);
      if (!r) { if (/^[-•]\s*\*\*plat/i.test(String(sp[i]).trim()) && /\(\d+ g\).*\(\d+ g\)/.test(sp[i])) combine = true; continue; }
      if (r.autre) { autres.push(r.autre); continue; }
      sp[i] = r.ligne; change = true; combine = combine || r.combine;
    }
    /* plateau à composer avec un choix d'accompagnement mais sans ligne dans la composition (ex. indien) : on l'ajoute après le plat */
    const gAcc = (p.groupes || []).find(g => groupeType(g) === 'acc' && !g.facultatif && (g.options || []).length);
    if (gAcc && !sp.some(l => /^[-•]\s*\*\*accompagnement/i.test(String(l).trim()))) {
      const k = sp.findIndex(l => /^[-•]\s*\*\*plat/i.test(String(l).trim()));
      if (k >= 0) {
        const o = gAcc.options.map(x => String(x.label || '').trim()).filter(Boolean).map(x => x.charAt(0).toLowerCase() + x.slice(1));
        const liste = o.length > 1 ? o.slice(0, -1).join(', ') + ' ou ' + o[o.length - 1] : o[0];
        sp.splice(k + 1, 0, `- **Accompagnement${o.length > 1 ? ' au choix' : ''}** : ${avecPoidsAcc(liste)}`); change = true;
      }
    }
  }
  const groupes = (p.groupes || []).map(g => {
    const t = groupeType(g); if (!t || g.facultatif) return g;
    if (t === 'acc' && (g.options || []).some(o => /naan|\bpain\b/i.test(o.label || ''))) return g; /* un pain ne se pèse pas : poids dans la composition */
    const titre = String(g.titre || '').replace(/\s*\(\d+\s*g\)\s*$/, '') + ` (${t === 'acc' ? ACC : plat} g)`;
    if (titre === g.titre) return g;
    change = true; return { ...g, titre };
  });
  if (!change) return autres.length ? { autres } : null;
  return { produit: { ...p, ...(sp ? { sousPhoto: sp } : {}), groupes }, combine, autres };
}

/* fiche technique : grammages Plat / Accompagnement, ingrédients en proportion */
const ACC_ING = /\briz\b|nouilles|p[âa]tes|penne|fusilli|pommes? de terre|grenailles|lentilles|boul[gh]+h?ou?r|semoule|quinoa|flan de l[ée]gumes|salade croquante|jeunes pousses|l[ée]gumes croquants|haricots verts/i;
const PESE = { g: 1, kg: 1, ml: 1, cl: 1, l: 1 };
const arrondi = q => q >= 10 ? Math.round(q) : Math.round(q * 10) / 10;
/* quantités des ingrédients recalculées : la part « plat » et la part « accompagnement » de l'élément, chacune à son nouveau poids.
   Poids cuit estimé : riz, pâtes, semoule… crus ou secs × 2,5. */
const CUIT = i => /\bcru|\bsec\b|crues|poids sec/i.test(i.nom || '') ? 2.5 : 1;
function reparti(e, plat, acc) {
  const L = e.ingredients || [];
  if (!(e.grammes > 0)) return L;
  const pese = i => PESE[i.unite] && i.qte != null;
  const estA = i => acc > 0 && plat > 0 ? ACC_ING.test(i.nom || '') : acc > 0;
  const poids = f => L.filter(i => pese(i) && f(i)).reduce((t, i) => t + i.qte * CUIT(i), 0);
  const pA = poids(estA), pP = poids(i => !estA(i)), tot = pA + pP;
  if (!tot) return L;
  /* une part sans ingrédient pesé (ex. flan de légumes compté à la pièce) : l'autre part est recalculée sur son seul poids */
  const deux = acc > 0 && plat > 0;
  const avantA = !deux ? e.grammes : pP && pA ? e.grammes * pA / tot : pA, avantP = !deux ? e.grammes : pP && pA ? e.grammes * pP / tot : pP;
  const k = i => estA(i) ? (avantA && acc ? acc / avantA : 1) : (avantP && plat ? plat / avantP : 1);
  return L.map(i => pese(i) ? { ...i, qte: arrondi(i.qte * k(i)) } : i);
}
function ficheAvecPoids(f, p, { combine } = {}) {
  if (!f || !Array.isArray(f.elements)) return null;
  const plat = platDe(p);
  const aAcc = f.elements.some(e => /^accompagnement/i.test(e.titre || ''));
  let change = false;
  const elements = f.elements.map(e => {
    const estAcc = /^accompagnement/i.test(e.titre || ''), estPlat = /^plat/i.test(e.titre || '');
    if (!estAcc && !estPlat) return e;
    if (/sushi|paella|naan/i.test(e.nom || '')) return e;
    const avecAcc = estPlat && !aAcc && (combine || (e.ingredients || []).some(i => ACC_ING.test(i.nom || '')));
    const g = estAcc ? ACC : plat + (avecAcc ? ACC : 0);
    if (e.grammes === g) return e;
    const ingredients = reparti(e, estAcc ? 0 : plat, estAcc ? ACC : avecAcc ? ACC : 0);
    const nom = avecAcc && !/accompagnement \d+ g/.test(e.nom || '') ? `${e.nom} (plat ${plat} g + accompagnement ${ACC} g)` : e.nom;
    change = true;
    return { ...e, grammes: g, nom, ingredients };
  });
  if (!change) return null;
  return { ...f, elements, estimee: f.estimee || 'Grammages plat / accompagnement changés le 3 décembre 2026 : quantités des ingrédients recalculées en proportion, à vérifier.' };
}

async function plateauxGrammages(store) {
  if (await store.get('_migr/plateauxGrammages')) return false;
  const faits = [], fiches = [], autres = [];
  for (const { id, data: p } of await store.list('produits')) {
    const r = produitAvecPoids(p);
    if (r?.autres?.length) autres.push([p.slug || id, ...r.autres]);
    if (r?.produit) { await store.set('produits/' + id, { ...r.produit, updatedAt: new Date().toISOString() }); faits.push(p.slug || id); }
    if (!r?.produit) continue;
    const f = await store.get('fichesTechniques/' + id);
    const nf = ficheAvecPoids(f, p, { combine: r?.combine });
    if (nf) { await store.set('fichesTechniques/' + id, { ...nf, majLe: new Date().toISOString() }); fiches.push(p.slug || id); }
  }
  /* plateau du jour : composition habituelle (les jours particuliers tapés à la main ne sont pas touchés) */
  const m = await store.get('plateauDuJour/menus');
  const ancien = 'suprême de volaille, sauce crème aux champignons, et son flan de légumes';
  if (m?.defaut && norm(m.defaut.plat) === norm(ancien)) await store.set('plateauDuJour/menus', { ...m, defaut: { ...m.defaut, plat: PDJ.DEFAUT.plat } });
  await store.set('_migr/plateauxGrammages', { at: new Date().toISOString(), faits, fiches, autres });
  console.log(`[demarrage] Plateaux repas : grammages plat/accompagnement sur ${faits.length} plateaux, ${fiches.length} fiches techniques${autres.length ? ' ; laissés : ' + autres.map(a => a[0]).join(', ') : ''}`);
  return true;
}

module.exports = { plateauxGrammages, produitAvecPoids, ficheAvecPoids, ligneAvecPoids, platDe };

/* Plateau Palais de l'Himalaya (indien) : riz pulao, riz aux petits pois, ajouté aux accompagnements au choix (Jean-Luc, 2026-12-03).
   « Pulao » = riz basmati cuit avec épices entières ; aux petits pois, on dit aussi « matar pulao ». 300 g comme tout accompagnement.
   Le cheese naan reste. Choix, composition, accroche et fiche technique (estimée, à vérifier). Une fois. */
const INDIEN_SLUG = 'plateau-repas-palais-de-jaipur';
const PULAO = { id: 'riz-pulao', label: 'Riz pulao (riz aux petits pois)', supCents: 0 };
async function rizPulao(store) {
  if (await store.get('_migr/plateauRizPulao')) return false;
  const p = await store.get('produits/' + INDIEN_SLUG);
  if (p) {
    const groupes = (p.groupes || []).map(g => {
      if (groupeType(g) !== 'acc' || (g.options || []).some(o => o.id === PULAO.id)) return g;
      const o = g.options.slice(), k = o.findIndex(x => /safran/i.test(x.label || ''));
      o.splice(k >= 0 ? k + 1 : 0, 0, { ...PULAO });
      return { ...g, options: o };
    });
    const sousPhoto = (p.sousPhoto || []).map(l => /^[-•]\s*\*\*accompagnement/i.test(String(l).trim()) && !/pulao/i.test(l)
      ? String(l).replace(/(riz au safran(?: \(\d+ g\))?)/i, `$1, riz pulao, riz aux petits pois (${ACC} g),`).replace(/,\s+ou\s+/, ' ou ').replace(/\),\s*ou /, ') ou ')
      : l);
    const extrait = String(p.extrait || '').replace(/Riz au safran ou cheese naan/, 'Riz au safran, riz pulao ou cheese naan');
    await store.set('produits/' + INDIEN_SLUG, { ...p, groupes, sousPhoto, extrait, updatedAt: new Date().toISOString() });
  }
  const f = await store.get('fichesTechniques/' + INDIEN_SLUG);
  if (f && Array.isArray(f.elements) && !f.elements.some(e => /pulao/i.test(e.nom || ''))) {
    const el = { titre: 'Accompagnement (au choix)', nom: 'Riz pulao (riz aux petits pois)', grammes: ACC,
      preparation: 'Faire revenir l’oignon dans le ghee avec les épices entières, ajouter le riz rincé puis les petits pois, couvrir d’eau (1,5 volume), cuire à couvert 12 min, laisser reposer 5 min et égrener.',
      ingredients: [['Riz basmati (cru)', 100, 'g', 240], ['Petits pois surgelés', 60, 'g', 220], ['Oignon', 15, 'g', 150], ['Ghee ou beurre clarifié', 8, 'g', 1200], ['Épices entières (cumin, cardamome, cannelle, laurier)', 1, 'g', 4000]]
        .map(([nom, qte, unite, prixCents]) => ({ nom, qte, unite, prixCents })) };
    const els = f.elements.slice(), k = els.map(e => /^accompagnement/i.test(e.titre || '')).lastIndexOf(true);
    els.splice(k >= 0 ? k + 1 : els.length, 0, el);
    await store.set('fichesTechniques/' + INDIEN_SLUG, { ...f, elements: els, estimee: f.estimee || 'Riz pulao ajouté le 3 décembre 2026 : quantités et prix estimés, à vérifier.', majLe: new Date().toISOString() });
  }
  await store.set('_migr/plateauRizPulao', { at: new Date().toISOString() });
  return true;
}
module.exports.rizPulao = rizPulao;

/* « Le plateau du jour » devient « Le plateau de la semaine » sur le site (Jean-Luc, 2026-12-03) ; la date sous le titre reste.
   Nom, textes Google, photo et titre de section de la page Plateaux repas. Adresse de la fiche inchangée. Une fois. */
async function plateauSemaine(store) {
  if (await store.get('_migr/plateauSemaine')) return false;
  const rem = x => JSON.parse(JSON.stringify(x).replace(/([Ll])e plateau du jour/g, (m, l) => l + 'e plateau de la semaine'));
  const p = await store.get('produits/' + DU_JOUR_SLUG);
  if (p) await store.set('produits/' + DU_JOUR_SLUG, { ...rem(p), updatedAt: new Date().toISOString() });
  const r = await store.get('rubriques/' + RUBRIQUE);
  if (r?.titresSections) await store.set('rubriques/' + RUBRIQUE, { ...r, titresSections: rem(r.titresSections) });
  await store.set('_migr/plateauSemaine', { at: new Date().toISOString() });
  return true;
}
module.exports.plateauSemaine = plateauSemaine;
