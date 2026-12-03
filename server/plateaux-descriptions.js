'use strict';
/* Plateaux repris des descriptions des formules (Jean-Luc, 2026-12-03 : « tu vas sur tous les buffets et tu regardes ce qu'il y a
   comme tête de liste, canapé saveur gourmet, canapé saveur végétarienne… et tu les rajoutes ») : on lit le texte de chaque fiche
   Cocktails & buffets, on crée les plateaux qui manquent (« à vérifier », pièces inconnues) et on les coche dans la formule.
   Rien n'est jamais retiré : ni plateau, ni case cochée. */
const PM = require('./plateaux-metro');

/* [motif dans le texte, motif pour reconnaître un plateau déjà rentré, nom du plateau créé, type, id d'un plateau de départ] */
const CATALOGUE = [
  [/saveurs? (des )?r[ée]gion/i, /saveurs? (des )?r[ée]gion/i, 'Saveurs des régions (canapés)', 'sale', 'saveurs-regions'],
  [/saveurs? v[ée]g[ée]tarien/i, /saveurs? v[ée]g[ée]tarien/i, 'Saveurs végétariennes (canapés)', 'sale', 'saveurs-vegetariennes'],
  [/saveurs? gourmet/i, /saveurs? gourmet/i, 'Saveurs gourmet (canapés)', 'sale'],
  [/canap[ée]s? (des )?tradition/i, /tradition/i, 'Canapés traditions', 'sale'],
  [/(mini[- ]?)?wraps?\b/i, /wrap/i, 'Mini wraps', 'sale', 'mini-wraps'],
  [/mini[- ]?clubs?|club[- ]?sandwich/i, /club/i, 'Mini clubs', 'sale', 'mini-clubs'],
  [/pains? surprise/i, /pains? surprise/i, 'Pain surprise', 'sale', 'pain-surprise'],
  [/mini[- ]?bagels?|\bbagels?\b/i, /bagel/i, 'Mini bagels', 'sale'],
  [/mini[- ]?brochettes?(?! de fruits)|brochettes? sal[ée]es?/i, /brochette(?!s? de fruits)/i, 'Mini brochettes', 'sale'],
  [/mini[- ]?burgers?/i, /burger/i, 'Mini burgers', 'sale'],
  [/mini[- ]?croques?|croque[- ]monsieur/i, /croque/i, 'Mini croques', 'sale'],
  [/navettes?/i, /navette/i, 'Navettes garnies', 'sale'],
  [/mini[- ]?quiches?/i, /quiche/i, 'Mini quiches', 'sale'],
  [/mini[- ]?pizzas?/i, /pizza/i, 'Mini pizzas', 'sale'],
  [/feuillet[ée]s?/i, /feuillet/i, 'Mini feuilletés', 'sale'],
  [/verrines? sal[ée]es?/i, /verrines? sal/i, 'Verrines salées', 'sale'],
  [/macarons?/i, /macaron/i, 'Assortiment de macarons', 'sucre'],
  [/petits?[- ]fours?/i, /^petits? fours? sucr/i, 'Petits fours sucrés', 'sucre', 'petits-fours'],
  [/mignardises?/i, /mignardise/i, 'Mignardises', 'sucre'],
  [/mini[- ]?[ée]clairs?|[ée]clairs?/i, /[ée]clair/i, 'Mini éclairs', 'sucre'],
  [/mini[- ]?choux|choux [àa] la cr[eè]me|chouquettes?/i, /chou/i, 'Mini choux', 'sucre'],
  [/tartelettes?/i, /tartelette/i, 'Mini tartelettes', 'sucre'],
  [/verrines? sucr[ée]es?/i, /verrines? sucr/i, 'Verrines sucrées', 'sucre'],
  [/brochettes? de fruits/i, /brochettes? de fruits/i, 'Brochettes de fruits', 'sucre'],
  [/cannel[ée]s?/i, /cannel/i, 'Mini cannelés', 'sucre'],
  [/mini[- ]?financiers?/i, /financier/i, 'Mini financiers', 'sucre'],
  [/mini[- ]?moelleux|moelleux au chocolat/i, /moelleux/i, 'Mini moelleux', 'sucre'],
];

const sansHtml = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/\*\*/g, '').replace(/&nbsp;|&#160;/g, ' ');
/* tout le texte d'une fiche : titre, accroche, descriptions, rubriques de composition, choix */
function texteFiche(p) {
  const out = [p?.titre, p?.extrait, p?.description, p?.sousPhoto, ...(p?.details || [])];
  for (const s of p?.sections || []) out.push(s?.titre, s?.note, s?.apres, ...(s?.items || []), ...(s?.paragraphes || []));
  for (const g of p?.groupes || []) out.push(g?.titre, ...(g?.options || []).map(o => o?.label));
  return out.map(sansHtml).filter(Boolean).join(' \n ');
}

/* produits : fiches du catalogue ; liste : plateaux déjà rentrés ; formules : { slug: compo enregistrée } (absente = jamais enregistrée)
   → nouvelle liste, compos à enregistrer, et le récap (plateaux créés, plateaux cochés par formule) */
function depuisDescriptions(produits = [], liste = [], formules = {}) {
  const L = PM.netteListe(liste), crees = [], coches = [], maj = {};
  const actifs = () => L.filter(x => !x.archive);
  const trouver = ([, re, nom, type, id]) => (id && actifs().find(x => x.id === id)) || actifs().find(x => re.test(x.nom || '') && PM.typeDe(x) === type) || actifs().find(x => (x.nom || '').toLowerCase() === nom.toLowerCase());
  for (const p of produits.filter(PM.estFormule)) {
    const t = texteFiche(p), vus = [];
    for (const c of CATALOGUE) {
      if (!c[0].test(t)) continue;
      let x = trouver(c);
      if (!x) {
        const archive = L.find(y => y.archive && (c[4] ? y.id === c[4] : c[1].test(y.nom || '')));
        if (archive) continue; /* plateau archivé par l'équipe : on ne le recrée pas */
        x = { id: (c[4] && !L.some(y => y.id === c[4])) ? c[4] : 'd' + Math.random().toString(36).slice(2, 9), nom: c[2], type: c[3], pieces: null, offres: [{ fournisseur: 'Metro', prixCents: null, pieces: null }], retenu: null, aVerifier: true };
        L.push(x); crees.push(x.nom);
      }
      if (!vus.includes(x.id)) vus.push(x.id);
    }
    if (!vus.length) continue;
    const avant = formules[p.slug] ? PM.nette(formules[p.slug]) : PM.depart(p);
    const deja = new Set(avant.plateaux.map(y => y.id));
    const ajout = vus.filter(id => !deja.has(id));
    if (!ajout.length && formules[p.slug]) continue;
    maj[p.slug] = { piecesParPers: avant.piecesParPers, piecesSalees: avant.piecesSalees, plateaux: [...avant.plateaux, ...ajout.map(id => ({ id, parPers: null }))] };
    if (ajout.length) coches.push({ slug: p.slug, titre: String(p.titre || '').replace(/\*\*/g, ''), plateaux: ajout.map(id => L.find(y => y.id === id)?.nom).filter(Boolean) });
  }
  return { liste: L, formules: maj, crees, coches };
}

module.exports = { CATALOGUE, texteFiche, depuisDescriptions };
