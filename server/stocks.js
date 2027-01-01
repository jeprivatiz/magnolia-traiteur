'use strict';
const { ecrireXlsx } = require('./tableur');
/*
 * Gestion des stocks à la voix (Jean-Luc, 2026-12-06) — Back-office › Gestion des stocks.
 * « Le moins possible de stylo » : on dit ce qu'on a reçu (« 24 Coca-Cola 1,5 L de chez Metro, au frigo 4 »),
 * l'IA remplit la fiche, la personne vérifie puis valide. Rien n'est enregistré sans validation.
 *
 * Modèle :
 *  - articles du stock : collection `stockArticles` (nom, catégorie, unité, fournisseur habituel, emplacement habituel,
 *    seuil d'alerte, `location` = matériel qui sort puis revient, `produits` = fiches du catalogue reliées avec un facteur :
 *    « 1 Grande assiette 25 cm vendue = 1 assiette sortie du stock »). Remplie une fois depuis le catalogue
 *    (boissons, matériel de location, plateaux achetés, produits Gourmanding, packs d'organisation).
 *  - bons : collection `stockBons` = une entrée, une sortie, un retour, une perte, un déplacement ou un inventaire.
 *    Chaque ligne garde ses effets (`effets` = [{ emplacement, delta }], `client` = delta du matériel chez les clients) :
 *    le stock du jour = la somme de tous les effets. Un bon ne se modifie pas : on l'annule (bon inverse) si besoin.
 *  - commandes : un devis signé réserve tout de suite ses articles reliés (« Réservé ») ; le jour de l'événement,
 *    la sortie se fait toute seule (ou plus tôt, en un clic ou à la voix). Le matériel loué passe alors « chez le client »
 *    jusqu'au bon de retour (casse notée).
 */
const { norm, esc } = require('./util');
const { valeurStock, prixEloignes, achatHtFiche, corrections } = require('./stock-valeur');

const CATEGORIES = [
  { id: 'alcool', nom: 'Boissons alcoolisées', ico: '🍷' },
  { id: 'soft', nom: 'Boissons non alcoolisées', ico: '🥤' },
  { id: 'congele', nom: 'Congelé', ico: '❄️' },
  { id: 'plateaux', nom: 'Plateaux repas', ico: '🍱' },
  /* plateaux achetés de « Gestion des plateaux » (canapés Metro, Gourmanding…) : à part, faciles à trouver (Jean-Luc, 2026-12-06) */
  { id: 'plateauxCocktail', nom: 'Plateaux cocktail et buffets', ico: '🍢' },
  { id: 'traiteur', nom: 'Plats, buffets et desserts', ico: '🍽' },
  { id: 'frais', nom: 'Frais', ico: '🥗' },
  { id: 'epicerie', nom: 'Épicerie sèche', ico: '🥫' },
  /* ce qui sert à cuisiner (sel, poivre, huile, farine…) : jamais sur le site ni dans le catalogue (Jean-Luc, 2026-12-06) */
  { id: 'cuisine', nom: 'Ingrédients de cuisine', ico: '🧂' },
  { id: 'consommable', nom: 'Emballages et consommables', ico: '🧻' },
  { id: 'materiel', nom: 'Matériel de location', ico: '🪑' },
  /* le matériel de la maison (ordinateurs, bureaux, frigos…) : jamais sur le site ni dans le catalogue (Jean-Luc, 2026-12-06) */
  { id: 'entreprise', nom: 'Équipement de l’entreprise', ico: '🏢' },
  { id: 'autre', nom: 'Autre', ico: '📦' },
];
const CAT_IDS = CATEGORIES.map(c => c.id);
/* catégories internes : créées seulement dans le stock, jamais reliées au catalogue ni louées */
const INTERNES = ['entreprise', 'cuisine'];
const catNom = id => (CATEGORIES.find(c => c.id === id) || CATEGORIES[CATEGORIES.length - 1]).nom;

/* emplacements et fournisseurs de départ (modifiables dans l'onglet Réglages) : ceux que Jean-Luc a cités le 2026-12-06 */
/* Congel 1 à 12 à la place de Frigo 1-5 / Congélateur 1-5 (Jean-Luc, 2026-12-06) */
const CONGELS = Array.from({ length: 12 }, (_, i) => `Congel ${i + 1}`);
const ANCIENS_FROIDS = ['Frigo 1', 'Frigo 2', 'Frigo 3', 'Frigo 4', 'Frigo 5', 'Congélateur 1', 'Congélateur 2', 'Congélateur 3', 'Congélateur 4', 'Congélateur 5'];
/* Frigo positif 11 à 17 à la place de Frigo positif 1, 2, 3 (Jean-Luc, 2026-12-06) */
const FRIGOS_POSITIFS = Array.from({ length: 7 }, (_, i) => `Frigo positif ${i + 11}`);
const EMPLACEMENTS = [...CONGELS, ...FRIGOS_POSITIFS, 'Pièce du fond 1', 'Stockage 2', 'Stockage 3', 'Stockage 4', 'Cave', 'Camion'];
const FOURNISSEURS = ['Metro', 'Gourmanding', 'Auchan', 'DS Distribution', 'Solia'];
const NON_RANGE = 'Non rangé';

const TYPES = {
  entree: { nom: 'Entrée de stock', court: 'Entrée', pre: 'ENT', ico: '📥' },
  sortie: { nom: 'Sortie de stock', court: 'Sortie', pre: 'SOR', ico: '📤' },
  retour: { nom: 'Retour de matériel', court: 'Retour', pre: 'RET', ico: '↩️' },
  perte: { nom: 'Perte ou casse', court: 'Perte', pre: 'PER', ico: '🗑' },
  deplacement: { nom: 'Changement d’emplacement', court: 'Déplacement', pre: 'DEP', ico: '🔀' },
  inventaire: { nom: 'Inventaire (comptage)', court: 'Inventaire', pre: 'INV', ico: '🔢' },
};

const s = (v, n = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const qteOk = v => { if (v == null || String(v).trim() === '') return null; const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? Math.round(Math.max(0, Math.min(1e6, n)) * 100) / 100 : null; };
const dateOk = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !isNaN(Date.parse(d + 'T12:00:00Z'));
const nb = n => String(Math.round((Number(n) || 0) * 100) / 100).replace('.', ',');
const cle = t => norm(t).replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^congel(ateur|e)?\b/, 'congel'); /* « congélateur 3 », « congèle 3 » = « Congel 3 » */
const CHIFFRES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15 };
/* comparaison des emplacements : « numéro », « n° » ignorés, nombres dits en lettres (Jean-Luc, 2026-12-06 : « congèle numéro 3 ») */
const cleEmpl = t => cle(String(t || '').replace(/n°\s*/gi, ' ')).replace(/\b(numero|num|no|n)\s+(?=\d)/g, '').replace(/\b(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze)\b/g, m => CHIFFRES[m]).replace(/\s+/g, ' ').trim();
const idDe = t => cle(t).replace(/ /g, '-').slice(0, 60) || 'article';
/* « 3 bouteilles », « 1 bouteille », abréviations laissées telles quelles */
const unitePl = (u, n) => { u = s(u, 30) || 'unité'; return Number(n) > 1 && !/[sx]$|\.$|^(kg|g|l|cl|ml)$/i.test(u) ? u.replace(/^(\S+)/, m => m + (/(eau|au)$/.test(m) ? 'x' : 's')) : u; };
/* unités du stock (Jean-Luc 2026-12-07 : « plateau », « Plateaux »… tapés à la main faisaient des doublons) :
   une liste à choisir ; tout ce qui est tapé est ramené à la forme simple (minuscule, singulier, kg, litre) */
const UNITES_STOCK = ['unité', 'plateau', 'pièce', 'kg', 'litre', 'bouteille', 'carton', 'boîte', 'sachet', 'paquet', 'lot'];
const UNITES_SYN = { u: 'unité', unite: 'unité', unites: 'unité', unité: 'unité', unités: 'unité', piece: 'pièce', pieces: 'pièce', pièces: 'pièce', pce: 'pièce', pcs: 'pièce', plateaux: 'plateau', plateaus: 'plateau', kilo: 'kg', kilos: 'kg', kgs: 'kg', kilogramme: 'kg', kilogrammes: 'kg', l: 'litre', litres: 'litre', lt: 'litre', boite: 'boîte', boites: 'boîte', boîtes: 'boîte', bouteilles: 'bouteille', btl: 'bouteille', cartons: 'carton', sachets: 'sachet', paquets: 'paquet', lots: 'lot' };
function uniteNorm(u) {
  const t = String(u || '').trim().replace(/\s+/g, ' ').replace(/^(par|à l'|à l’|a l'|a l’|en|au|à la|a la)\s*/i, '').toLowerCase().slice(0, 30);
  if (!t) return 'unité';
  if (UNITES_SYN[t]) return UNITES_SYN[t];
  if (UNITES_STOCK.includes(t)) return t;
  const sg = t.replace(/(s|x)$/, ''); const k = UNITES_STOCK.find(x => norm(x) === norm(sg) || norm(x) === norm(t));
  return k || t;
}
const qteTxt = (n, u) => `${nb(n)} ${unitePl(u, n)}`;

/* ---------- articles ---------- */
const ALCOOL = /chardonnay|brouilly|gris de|planteur|pinot|merlot|sauvignon|viognier|syrah|grenache|cuvee|\baop\b|\baoc\b|\bigp\b|punch|champagne|vin\b|vins\b|rouge|blanc\b|rose\b|rosé|chablis|bordeaux|bourgogne|whisky|whiskey|gin\b|rhum|vodka|biere|bière|sangria|cremant|crémant|prosecco|cidre|liqueur|cognac|armagnac|pastis|ti.punch|aperol|spritz|porto|martini/;
/* boisson du catalogue → alcoolisée ou non */
const categorieBoisson = p => { const n = norm(p.titre || ''); return /\b(gobelet|tire.bouchon|seau|verre)\b/.test(n) ? 'materiel' : /\bglacon/.test(n) ? 'congele' : ALCOOL.test(norm(`${p.titre || ''} ${p.sousRubrique || ''} ${p.section || ''}`)) && !/\b(sans alcool|jus|nectar|eau|soda|cola|limonade|citronnade|the|pepsi)\b/.test(n) ? 'alcool' : 'soft'; };
/* fiches du catalogue qui sont de vrais objets (pas un service, un forfait, une prestation par personne) */
const SERVICE = /^(personne|barman|forfait|prestation|heure|h|location)$/i;
const estObjet = p => !!p && !SERVICE.test(String(p.unite || '').trim()) && !/open bar|bar a |bar à |livraison|pack|set de vaisselle|vaisselle complete|vaisselle complète|decoration|décoration|photo booth|materiel traiteur|matériel traiteur/i.test(norm(p.titre || ''));
const MATERIEL_MOTS = /table|nappe|chaise|mange.debout|verre|flute|flûte|tumbler|assiette|bol\b|couvert|chafing|bain.marie|tente|etuve|étuve|cuiseur|four|tireuse|bouilloire|plateau or|plateau noir|rehausseur|soliflore|plante|tablier|torchon|sac isotherme|rack|vasque|presentoir|présentoir/;

/* photo du produit (Jean-Luc, 2026-12-06 : « savoir quelle tête il a » pour les extras) : envoyée au back-office, ou celle du catalogue */
const PLACES_MAX = 6;
const photoOk = u => /^(\/media\/|\/site\/|https:\/\/)[^\s"'<>]+$/.test(String(u || ''));
function nettoyerArticle(a = {}, id) {
  const categorie = CAT_IDS.includes(a.categorie) ? a.categorie : 'autre';
  /* plusieurs photos d'endroits (Jean-Luc 2026-12-06 : le champagne à deux endroits du bureau) ; photoPlace = la première */
  /* catégories en plus (Jean-Luc 2026-12-06 : un plateau cocktail aussi dans « Congelé ») : 3 au plus, compté une seule fois */
  const autres = [...new Set((Array.isArray(a.autresCats) ? a.autresCats : []).filter(c => CAT_IDS.includes(c) && c !== categorie && c !== 'plateaux'))].slice(0, 3);
  /* plusieurs fournisseurs (6 au plus) ; « fournisseur » = le premier, l'habituel */
  const fours = [...new Set([a.fournisseur, ...(Array.isArray(a.fournisseurs) ? a.fournisseurs : [])].map(f => s(f, 60)).filter(Boolean))].slice(0, 6);
  const places = [...new Set((Array.isArray(a.photosPlace) ? a.photosPlace : [a.photoPlace]).filter(photoOk).map(u => s(u, 400)))].slice(0, PLACES_MAX);
  const produits = INTERNES.includes(categorie) ? [] : (Array.isArray(a.produits) ? a.produits : []).map(x => ({ slug: s(x?.slug, 160), facteur: qteOk(x?.facteur) || 1 })).filter(x => x.slug).slice(0, 20);
  return {
    id: id || a.id || idDe(a.nom), nom: s(a.nom, 140) || 'Article sans nom', categorie, ...(autres.length ? { autresCats: autres } : {}), unite: uniteNorm(s(a.unite, 30)),
    fournisseur: fours[0] || '', ...(fours.length > 1 ? { fournisseurs: fours } : {}), emplacement: s(a.emplacement, 60), seuil: qteOk(a.seuil),
    location: INTERNES.includes(categorie) ? false : categorie === 'materiel' ? a.location !== false : !!a.location, ...(dateOk(a.dateAchat) ? { dateAchat: a.dateAchat } : {}), produits, ...(a.origine ? { origine: s(a.origine, 40) } : {}),
    ...(qteOk(a.prixHt) > 0 ? { prixHt: qteOk(a.prixHt) } : {}), ...(a.gout === 'sale' || a.gout === 'sucre' ? { gout: a.gout } : {}), ...(s(a.remarque, 600) ? { remarque: s(a.remarque, 600) } : {}), ...(photoOk(a.photoCatalogue) ? { photoCatalogue: s(a.photoCatalogue, 400) } : {}),
    ...(a.masque ? { masque: true } : {}), ...(a.horsStock ? { horsStock: true, masque: true } : {}), ...(photoOk(a.photo) ? { photo: s(a.photo, 400) } : {}), ...(places.length ? { photoPlace: places[0], photosPlace: places } : {}),
  };
}

/* Photo du produit des articles Gourmanding (Jean-Luc, 2026-12-06 : « aller sur le site de Gourmanding et mettre les photos
   correspondant à leurs produits ») : copie de la photo de sa page gourmanding.com (relevée le 2026-12-06, 72 produits),
   dans public/site/stock/gourmanding/<page>.webp. Usage interne (reconnaître le carton au stock), jamais montrée sur le site.
   Correspondance seulement sur le nom exact (accents, majuscules, espaces ignorés) : un article sans correspondance sûre est signalé, pas deviné. */
const DOSSIER_GOURM = require('path').join(__dirname, '..', 'public', 'site', 'stock', 'gourmanding');
const cleNom = t => norm(String(t || '')).replace(/[^a-z0-9]+/g, ' ').trim();
function photoGourmanding(g) {
  const page = String(g?.url || '').replace(/\/+$/, '').split('/').pop();
  return page && require('fs').existsSync(require('path').join(DOSSIER_GOURM, page + '.webp')) ? `/site/stock/gourmanding/${page}.webp` : '';
}
/* articles du fournisseur (sans photo du produit) → { poses: [{ id, photo }], sans: [noms sans correspondance sûre] } */
function photosFournisseur(articles = [], liste = [], { fournisseur = /gourmanding|gourmandine/i, photoDe = photoGourmanding } = {}) {
  const parNom = new Map();
  for (const g of liste) { const k = cleNom(g.nom), ph = photoDe(g); if (k && ph) parNom.set(k, parNom.has(k) && parNom.get(k) !== ph ? null : ph); }
  const poses = [], sans = [];
  for (const a of articles) {
    if (!a || a.photo || !fournisseur.test(String(a.fournisseur || ''))) continue;
    const ph = parNom.get(cleNom(a.nom));
    if (ph) poses.push({ id: a.id, photo: ph }); else sans.push(a.nom);
  }
  return { poses, sans };
}

/* Même chose pour les plateaux Metro (Jean-Luc, 2026-12-06 : « quand on aura fait Gourmandine, on fera aussi Metro ») : photo de la fiche
   shop.metro.fr de chaque plateau relevé dans metro-compositions.js (35 sur 37 ; Metro n'a pas de photo pour Saveurs de nos Régions
   ni pour les Canapés végétariens), copiée dans public/site/stock/metro/<BTY>.webp. Un plateau de « Gestion des plateaux » est relié
   à un produit Metro seulement si c'est sûr : même composition (remplie depuis Metro), ou un seul produit Metro dont tous les mots clés sont
   dans son nom. Sinon il est signalé. */
const DOSSIER_METRO = require('path').join(__dirname, '..', 'public', 'site', 'stock', 'metro');
function photoMetro(c) {
  const id = String(c?.url || '').trim();
  return /^BTY-X\d+$/.test(id) && require('fs').existsSync(require('path').join(DOSSIER_METRO, id + '.webp')) ? `/site/stock/metro/${id}.webp` : '';
}
const motsDe = t => norm(String(t || '')).split(/[^a-z0-9]+/).filter(Boolean);
/* plateau en assortiment acheté (Metro, Transgourmet…) : jamais un plat du catalogue ni du matériel */
const estGourmanding = a => !!a && (a.origine === 'Gourmanding' || [a.fournisseur, ...(a.fournisseurs || [])].some(f => /gourmand/i.test(String(f || ''))));
const estPlateauAssortiment = a => !!a && (a.origine === 'plateaux achetés' || (/^plateaux?\b/i.test(String(a.nom || '').trim()) && a.origine !== 'catalogue' && ['congele', 'frais', 'autre', 'plateauxCocktail'].includes(a.categorie)));
/* ce qu'il faut changer pour qu'il soit dans Plateaux cocktail (principale) ET Congelé ; null s'il l'est déjà */
function plateauAssortiment(a) {
  if (!estPlateauAssortiment(a)) return null;
  const autres = [...new Set(['congele', ...(a.autresCats || [])].filter(c => c !== 'plateauxCocktail' && c !== 'frais' && c !== 'autre'))].slice(0, 3);
  if (a.categorie === 'plateauxCocktail' && (a.autresCats || []).join() === autres.join()) return null;
  return { categorie: 'plateauxCocktail', autresCats: autres };
}
const nomPlateau = pl => `Plateau ${String(pl?.nom || '').replace(/^plateau\s+/i, '')}`;
const blancTxt = t => String(t || '').replace(/\s+/g, ' ').trim();
/* plateau (nom, composition) → produit Metro sûr, ou null */
function produitMetro(pl, compos = []) {
  const C = compos.filter(c => /metro/i.test(c.four || ''));
  const memeCompo = blancTxt(pl?.composition) ? C.filter(c => c.compo && blancTxt(c.compo) === blancTxt(pl.composition)) : [];
  if (memeCompo.length === 1) return memeCompo[0];
  const m = motsDe(pl?.nom), a = w => String(w).split('|').some(v => m.some(t => t.startsWith(v)));
  /* mots qui départagent, sauf les mots trop communs (« petits fours », « canapés », « mini »…) et les nombres */
  const COMMUN = /^(four|canape|mini|sale|saveur|apero|assortiment|cocktail)$|^\d+$/;
  const L = C.filter(c => (c.cles || []).length && c.cles.every(a)).map(c => ({ c, v: 10 * c.cles.length + (c.plus || []).filter(w => !COMMUN.test(w) && a(w)).length }))
    .sort((x, y) => y.v - x.v);
  /* un seul produit, ou un produit qui l'emporte nettement (« Macarons Barista », « Mini burgers foie gras ») ; à égalité : rien */
  return L.length && (L.length === 1 || L[0].v > L[1].v) ? L[0].c : null;
}
/* plateaux (metro/plateaux) → produit Metro sûr ; articles « Plateau … » sans photo → { poses, sans } */
function photosPlateauxMetro(articles = [], plateaux = [], compos = [], { photoDe = photoMetro } = {}) {
  const produitDe = pl => produitMetro(pl, compos);
  const parNom = new Map();
  for (const pl of plateaux) {
    if (!pl || pl.archive || !String(pl.nom || '').trim() || !(pl.offres || []).some(o => /metro/i.test(o?.fournisseur || ''))) continue;
    const c = produitDe(pl), ph = c ? photoDe(c) : '';
    parNom.set(cleNom(nomPlateau(pl)), ph ? { photo: ph, produit: c.nom } : { photo: '', raison: c ? `pas de photo chez Metro (${c.nom})` : 'produit Metro pas trouvé à coup sûr' });
  }
  const poses = [], sans = [];
  for (const a of articles) {
    if (!a || a.photo) continue;
    const x = parNom.get(cleNom(a.nom));
    if (!x) continue;
    if (x.photo) poses.push({ id: a.id, photo: x.photo, produit: x.produit }); else sans.push(`${a.nom} : ${x.raison}`);
  }
  return { poses, sans };
}

/* Rapprochement plus souple (Jean-Luc, 2026-12-06 : « mini bagel légumes du soleil », « mini bagel fromage saumon » restés sans photo) :
   tous les produits du stock sans photo, y compris ceux repris du catalogue ou ajoutés plus tard, sont comparés aux produits relevés
   chez Gourmanding et Metro. Mots comparés sans accents ni majuscules, sans les petits mots (de, du, aux…), sans « végé / vegan »,
   pluriels ramenés au singulier. Gourmanding : même liste de mots, ou le nom du stock contient tout le nom Gourmanding (le plus long
   gagne), ou il est contenu dans UN SEUL produit Gourmanding. Un produit d'un autre fournisseur n'est jamais rapproché de Gourmanding ;
   sans fournisseur, seulement la même liste de mots. Metro : règles des plateaux (mots clés, même composition). Une photo déjà posée
   n'est jamais touchée ; chaque produit n'est essayé qu'une fois par version de la liste (une photo retirée à la main ne revient pas). */
const PETITS_MOTS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'a', 'au', 'aux', 'et', 'en', 'x', 'plateau', 'carton', 'gourmanding', 'gourmandine', 'metro', 'vege', 'vegan', 'vegetarien', 'vegetarienne', 'veggie', 'pre', 'piece', 'pieces']);
const motsSig = t => [...new Set(norm(String(t || '')).split(/[^a-z0-9]+/).filter(Boolean).map(w => w.length > 3 ? w.replace(/[sx]$/, '') : w).filter(w => !PETITS_MOTS.has(w)))];
function produitGourmanding(nom, liste = [], { strict = false } = {}) {
  const A = motsSig(nom); if (!A.length) return null;
  const G = liste.map(g => ({ g, M: motsSig(g.nom) })).filter(x => x.M.length);
  const dans = (X, Y) => X.every(w => Y.includes(w));
  const egaux = G.filter(x => x.M.length === A.length && dans(A, x.M));
  if (egaux.length === 1) return egaux[0].g;
  if (egaux.length || strict) return null;
  /* le nom du stock contient tout le nom Gourmanding (au moins 2 mots) : le plus long, s'il est seul de sa longueur */
  const contenus = G.filter(x => x.M.length >= 2 && dans(x.M, A)).sort((x, y) => y.M.length - x.M.length);
  if (contenus.length) return contenus.length === 1 || contenus[0].M.length > contenus[1].M.length ? contenus[0].g : null;
  /* le nom du stock (au moins 2 mots) n'est contenu que dans un seul produit Gourmanding */
  const englobants = A.length >= 2 ? G.filter(x => dans(A, x.M)) : [];
  return englobants.length === 1 ? englobants[0].g : null;
}
const VERSION_PHOTOS_AUTO = 'v3-gourmanding72-metro35';
/* articles sans photo → { poses: [{ id, photo, produit, four }], sans: [{ id, nom, four }] } ; deja = ids déjà essayés */
function photosAuto(articles = [], { gourmanding = [], metro = [], plateaux = [], deja = {} } = {}) {
  const plParNom = new Map(plateaux.filter(pl => pl && !pl.archive).map(pl => [cleNom(nomPlateau(pl)), pl]));
  const poses = [], sans = [];
  for (const a of articles) {
    if (!a || a.photo || Object.prototype.hasOwnProperty.call(deja, a.id)) continue;
    const fours = [a.fournisseur, ...(a.fournisseurs || [])].filter(Boolean).map(f => norm(f));
    const estG = fours.some(f => /gourmandin/.test(f)), estM = fours.some(f => /metro/.test(f)), aucun = !fours.length;
    let trouve = null;
    if (estG || aucun) { const g = produitGourmanding(a.nom, gourmanding, { strict: aucun }); const ph = g && photoGourmanding(g); if (ph) trouve = { photo: ph, produit: g.nom, four: 'Gourmanding' }; }
    /* Metro : seulement les plateaux (repris de Gestion des plateaux ou rangés en plateaux cocktail), jamais une bouteille « Prestige »… */
    const plM = plParNom.get(cleNom(a.nom)), estPlateau = !!plM || a.origine === 'plateaux achetés' || a.categorie === 'plateauxCocktail' || (a.autresCats || []).includes('plateauxCocktail');
    if (!trouve && estM && estPlateau) {
      const pl = plM || {}, c = produitMetro({ nom: String(a.nom).replace(/^plateau\s+/i, ''), composition: pl.composition }, metro), ph = c && photoMetro(c);
      if (ph) trouve = { photo: ph, produit: c.nom, four: 'Metro' };
    }
    if (trouve) poses.push({ id: a.id, ...trouve });
    else if (estG || (estM && estPlateau)) sans.push({ id: a.id, nom: a.nom, four: estG ? 'Gourmanding' : 'Metro' });
  }
  return { poses, sans };
}

/* liste de départ, d'après tout ce qui est déjà rentré sur le site (Jean-Luc : « tu sais plus ou moins tout ce qu'on a ») */
/* Jean-Luc (2026-12-06) : « effacer tout ce que j'ai mis en test et mettre à la place tout ce qu'on a sur le catalogue » :
   chaque fiche visible devient un article (nom, prix d'achat HT, fournisseur), quantité à 0 ; l'équipe complète ensuite
   la quantité, l'emplacement et les photos (onglet « À compléter »). La photo du catalogue n'est qu'un repère (photoCatalogue) :
   la vraie photo du produit est prise par l'équipe. Personnel = des personnes ; plateaux repas = déjà comptés sur leur fiche. */
const RUB_HORS_STOCK = new Set(['personnel', 'plateaux-repas', 'lieux']);
/* commandés au fur et à mesure à des restaurateurs extérieurs : jamais dans le stock (Jean-Luc, 2026-12-06) —
   spécialités indienne, népalaise (même fournisseur que l'indien), chinoise, libanaise, et les plateaux de fruits de mer */
const SOUS_EXTERIEURS = /indien|nepal|chinois|libanais/;
const commandeExterieure = p => !!p && (p.rubrique === 'grand-large' || (p.rubrique === 'saveurs-du-monde' && SOUS_EXTERIEURS.test(String(p.sous || ''))));
function articlesDepuisCatalogue({ produits = [], plateauxMetro = [], gourmanding = [], kits = [] } = {}) {
  const out = new Map();
  const ajoute = a => { const x = nettoyerArticle(a); let id = x.id, i = 2; while (out.has(id) && out.get(id).nom !== x.nom) id = x.id + '-' + i++; if (!out.has(id)) out.set(id, { ...x, id }); };
  for (const p of produits) {
    if (!p || p.statut === 'masque' || RUB_HORS_STOCK.has(p.rubrique) || commandeExterieure(p)) continue;
    const traiteur = !['boissons', 'indispensables', 'mobilier-a-la-location', 'musique-animations'].includes(p.rubrique);
    /* boissons et matériel : seulement les objets (pas un open bar, un DJ…) ; plats et buffets : tous, même vendus « à la personne » */
    if (traiteur ? /livraison|frais de/i.test(norm(p.titre || '')) : !estObjet(p)) continue;
    const titre = String(p.titre || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim(); if (!titre) continue;
    const base = { fournisseur: (p.fournisseurs || [])[0] || '', emplacement: '', prixHt: achatHtFiche(p), photoCatalogue: p.photos?.[0]?.src || '', origine: 'catalogue' };
    if (p.rubrique === 'boissons') {
      const cb = categorieBoisson(p);
      ajoute({ ...base, nom: titre, categorie: cb, unite: p.unite || (cb === 'materiel' ? 'pièce' : 'bouteille'), ...(cb === 'materiel' ? { location: /gobelet|verre|seau/.test(norm(titre)) } : {}), produits: [{ slug: p.slug, facteur: 1 }] });
    } else if (['indispensables', 'mobilier-a-la-location', 'musique-animations'].includes(p.rubrique)) {
      ajoute({ ...base, nom: titre.replace(/\s+[—–-]\s+/g, ' '), categorie: 'materiel', unite: p.unite || 'pièce', location: true, produits: [{ slug: p.slug, facteur: 1 }] }); /* sono comprise : réservée par les devis signés (Jean-Luc, 2026-12-06) */
    } else {
      /* plats, buffets, desserts… : pas reliés aux devis (on ne décompte pas un buffet préparé à la commande) */
      ajoute({ ...base, nom: titre, categorie: 'traiteur', unite: p.unite || 'pièce', produits: [] });
    }
  }
  for (const pl of plateauxMetro) {
    const f = (pl.offres || []).find(o => o.fournisseur)?.fournisseur || 'Metro';
    ajoute({ nom: nomPlateau(pl), categorie: 'plateauxCocktail', autresCats: ['congele'], unite: 'plateau', fournisseur: f, seuil: 4, origine: 'plateaux achetés' }); /* alerte à 4 plateaux (Jean-Luc, 2026-12-06) */
  }
  for (const g of gourmanding) {
    const nom = String(g.nom || '').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase()).replace(/\s+/g, ' ').trim();
    if (nom) ajoute({ nom, categorie: 'congele', unite: 'carton', fournisseur: g.four || 'Gourmanding', origine: 'Gourmanding', photo: photoGourmanding(g) });
  }
  for (const k of kits) for (const c of k.composants || []) {
    const n = norm(c.nom);
    ajoute({ nom: c.nom, categorie: MATERIEL_MOTS.test(n) && !/jetable|bambou|biodegradable|biodégradable|gants|poubelle|serviette|carte de visite|bodega/.test(n) ? 'materiel' : 'consommable', unite: 'pièce', location: !!k.recup && MATERIEL_MOTS.test(n), origine: 'packs d’organisation' });
  }
  return [...out.values()].sort((a, b) => CAT_IDS.indexOf(a.categorie) - CAT_IDS.indexOf(b.categorie) || a.nom.localeCompare(b.nom, 'fr'));
}

/* ---------- calcul du stock ---------- */
/* stock du jour, d'après tous les bons : { [articleId]: { parEmpl: { emplacement: qte }, total, client, parDevis: { devisId: qte chez le client } } } */
function calculer(bons = []) {
  const S = {};
  const a = id => (S[id] ||= { parEmpl: {}, total: 0, client: 0, parDevis: {} });
  for (const b of bons) {
    if (!b || b.annule) continue;
    for (const l of b.lignes || []) {
      const x = a(l.articleId);
      for (const e of l.effets || []) { x.parEmpl[e.emplacement] = Math.round(((x.parEmpl[e.emplacement] || 0) + e.delta) * 100) / 100; x.total = Math.round((x.total + e.delta) * 100) / 100; }
      if (l.client) { x.client = Math.round((x.client + l.client) * 100) / 100; if (b.devisId) x.parDevis[b.devisId] = Math.round(((x.parDevis[b.devisId] || 0) + l.client) * 100) / 100; }
    }
  }
  for (const x of Object.values(S)) for (const [k, v] of Object.entries(x.parEmpl)) if (!v) delete x.parEmpl[k];
  return S;
}

/* articles d'une commande : lignes du devis reliées aux articles (slug du catalogue × facteur) */
function besoinsDevis(devis, articles = []) {
  const parSlug = new Map();
  for (const a of articles) if (!a.masque) for (const p of a.produits || []) { if (!parSlug.has(p.slug)) parSlug.set(p.slug, []); parSlug.get(p.slug).push({ a, f: p.facteur || 1 }); }
  const besoin = new Map();
  for (const l of devis?.lignes || []) {
    const L = parSlug.get(l.produit); if (!L) continue;
    for (const { a, f } of L) besoin.set(a.id, Math.round(((besoin.get(a.id) || 0) + (Number(l.qte) || 0) * f) * 100) / 100);
  }
  return [...besoin].filter(([, q]) => q > 0).map(([articleId, qte]) => ({ articleId, qte }));
}

/* une commande est-elle ferme ? (même règle que Prépa de commande : signée, ou facturée) */
const commandeFerme = (d, facturees = new Set()) => !!d && d.statut !== 'refuse' && (d.statut === 'accepte' || facturees.has(d.id));

/* commandes à suivre : réservées (pas encore sorties), et matériel encore chez le client */
function commandes({ devis = [], facturees = new Set(), articles = [], bons = [], debut = '', aujourdhui = '' }) {
  const sortis = new Set(bons.filter(b => !b.annule && b.type === 'sortie' && b.devisId).map(b => b.devisId));
  const S = calculer(bons), out = [];
  for (const d of devis) {
    if (!commandeFerme(d, facturees)) continue;
    const date = d.evenement?.date || '';
    if (!dateOk(date) || (debut && date < debut)) continue;
    const besoins = besoinsDevis(d, articles);
    const chez = Object.entries(S).filter(([, x]) => x.parDevis[d.id] > 0).map(([articleId, x]) => ({ articleId, qte: x.parDevis[d.id] }));
    if (!besoins.length && !chez.length) continue;
    const sorti = sortis.has(d.id);
    const ev = d.evenement || {}, adresse = [ev.lieu, ev.adresse, [ev.cp, ev.ville].filter(Boolean).join(' ')].map(v => String(v || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(', ');
    out.push({ devisId: d.id, numero: d.numero || '', client: d.clientNom || d.client?.nom || '', clientId: d.clientId || '', tel: d.client?.tel || '', adresse, horaire: ev.horaire || '', date, lieu: ev.lieu || ev.ville || '', sorti, aSortir: !sorti, enRetard: !sorti && date < aujourdhui, besoins, chez });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* état du stock du jour : une ligne par article */
/* Salé / sucré (Jean-Luc, 2026-12-07) : choix de la fiche (gout), sinon deviné d'après le nom, pour la nourriture seulement.
   Même liste de mots que le back-office (STK_SALE / STK_SUCRE dans public/admin/admin.js) : les deux à garder ensemble. */
const ALIM = new Set(['congele', 'plateauxCocktail', 'traiteur', 'frais', 'epicerie', 'cuisine', 'plateaux']);
const MOTS_SALE = /\b(foie gras|chevre|saumon|fromage|jambon|poulet|boeuf|canard|magret|crevettes?|legumes?|piment|truffe|tartufo|canapes?|wraps?|quiche|pizza|tomates?|olives?|thon|crabe|cabillaud|porc|agneau|veau|chorizo|lardons?|oeufs?|epinards?|champignons?|parmesan|mozzarella|feta|ricotta|roquefort|comte|emmental|brie|camembert|basilic|pesto|tapenade|houmous|falafels?|samoussas?|accras|nems?|sushis?|makis?|blinis?|tartare|tartines?|club|sandwichs?|bagels?|burgers?|croque|feuilletes?|gougeres?|brochettes?|krokini|sale|salee?s?|aumonieres?|escargots?|saint jacques|homard|langoustines?|caviar|anchois|sardines?|asperges?|courgettes?|aubergines?|poivrons?|oignons?|curry|pommes? de terre|frites|riz|pates|soupe|veloute|terrine|pate en croute|rillettes|charcuterie|saucisses?|merguez|kebab|tacos|fajitas|panini|focaccia|bruschetta|gaspacho|vegetarien|vege)\b/;
const MOTS_SUCRE = /\b(chocolat|vanille|caramel|framboises?|fraises?|citron|fruits? rouges?|mangue|passion|coco|praline|nougat|meringues?|guimauves?|beignets?|crepes?|gaufres?|sorbets?|glaces?|baba|madeleines?|sables?|muffins?|donuts?|patisseries?|mignardises?|desserts?|tartes?|tartelettes?|gateaux?|cakes?|cookies?|brownies?|financiers?|eclairs?|choux|creme brulee|mousse|tiramisu|panna cotta|cheesecake|sucres?|sucree?s?|macarons?|canneles?|opera|fondants?|moelleux|pommes?|poires?|abricots?|myrtilles?|cerises?|pistache|noisettes?|amandes?|marrons?|miel|crumble|clafoutis|flan|profiteroles?|religieuses?|paris brest|millefeuilles?|entremets?|cupcakes?|bonbons?|confiseries?|viennoiseries?|croissants?|pains? au chocolat|brioches?|chouquettes?|cannoli|churros|tropeziennes?|petits? fours?|savarins?|kouign|far breton|galettes? des rois|buches?|charlottes?|bavarois|fruits?|ananas|banane|kiwi|agrumes?|orange|speculoos|nutella|praline|calissons?|dragees?|truffes? au chocolat|canneles?|caneles?|baklavas?|mirlitons?|aquarelles?|loukoums?|cornes? de gazelle|makrouts?|mendiants?|florentins?|tuiles?|palmiers?|nonnettes?|pastel de nata|pasteis|tropeziennes?)\b/;
/* ordre : choix fait à la main (gout) > avis de l'IA sur le nom ou la photo de la boîte (goutIa, tant que le nom n'a pas changé) > mots du nom */
const goutIaDe = a => (a.goutIa === 'sale' || a.goutIa === 'sucre') && a.goutIaNom === a.nom ? a.goutIa : '';
const estAlim = a => ALIM.has(a.categorie) || (a.autresCats || []).some(c => ALIM.has(c));
function goutDe(a = {}) {
  if (a.gout === 'sale' || a.gout === 'sucre') return a.gout;
  if (!estAlim(a)) return '';
  if (goutIaDe(a)) return goutIaDe(a);
  const n = norm(a.nom || '').replace(/[^a-z0-9]+/g, ' ');
  if (/\btruffes? au chocolat\b/.test(n)) return 'sucre';
  return MOTS_SALE.test(n) ? 'sale' : MOTS_SUCRE.test(n) ? 'sucre' : 'sale';
}
function etat({ articles = [], bons = [], cmd = [] }) {
  const S = calculer(bons), res = {}, prix = {}, le = {};
  for (const b of bons) if (!b.annule && b.type === 'entree') for (const l of b.lignes || []) if (l.prixHt > 0) { prix[l.articleId] = l.prixHt; le[l.articleId] = b.at || ''; } /* dernier prix d'achat connu */
  /* sinon le prix de la fiche ; un prix changé sur la fiche APRÈS la dernière entrée passe devant */
  for (const a of articles) if (a.prixHt > 0 && (!prix[a.id] || (a.prixMajLe && a.prixMajLe > le[a.id]))) prix[a.id] = a.prixHt;
  for (const c of cmd) if (c.aSortir) for (const b of c.besoins) res[b.articleId] = (res[b.articleId] || 0) + b.qte;
  const vus = new Set(articles.map(a => a.id));
  return articles.filter(a => !a.masque || (S[a.id] && S[a.id].total)).map(a => {
    const x = S[a.id] || { parEmpl: {}, total: 0, client: 0 };
    const reserve = Math.round((res[a.id] || 0) * 100) / 100, dispo = Math.round((x.total - reserve) * 100) / 100;
    return { id: a.id, nom: a.nom, categorie: a.categorie, autresCats: a.autresCats || [], gout: goutDe(a), goutSource: a.gout === 'sale' || a.gout === 'sucre' ? 'main' : goutIaDe(a) ? (a.goutPhoto ? 'photo' : 'ia') : '', unite: a.unite, fournisseur: a.fournisseur || '', fournisseurs: a.fournisseurs || (a.fournisseur ? [a.fournisseur] : []), photo: a.photo || '', photoPlace: a.photoPlace || '', photosPlace: a.photosPlace || (a.photoPlace ? [a.photoPlace] : []), photoCatalogue: a.photoCatalogue || '', dateAchat: a.dateAchat || '', vu: !!S[a.id], /* au moins un bon : quantité déjà comptée ou entrée */ emplacementHabituel: a.emplacement || '', location: !!a.location, seuil: a.seuil,
      enStock: x.total, parEmpl: x.parEmpl, reserve, dispo, chezClients: x.client, alerte: !S[a.id] ? '' /* pas encore compté : pas d'alerte (Jean-Luc, 2026-12-06) */ : dispo < 0 ? 'manque' : a.seuil != null && dispo <= a.seuil ? 'bas' : '', relie: (a.produits || []).length > 0, ...(prix[a.id] ? { prixHt: prix[a.id], valeurHt: Math.round(prix[a.id] * Math.max(0, x.total) * 100) / 100, ...(prixEloignes(prix[a.id], a.prixHt) ? { prixFiche: a.prixHt } : {}) } : {}) };
  }).concat(Object.keys(S).filter(id => !vus.has(id)).map(id => ({ id, nom: id, categorie: 'autre', unite: 'unité', fournisseur: '', enStock: S[id].total, parEmpl: S[id].parEmpl, reserve: 0, dispo: S[id].total, chezClients: S[id].client, alerte: '', efface: true })));
}

/* regroupement pour l'écran et le document : par catégorie, par emplacement ou par fournisseur */
function grouper(lignes, par = 'categorie') {
  const G = new Map(), met = (k, l) => { if (!G.has(k)) G.set(k, []); G.get(k).push(l); };
  for (const l of lignes) {
    if (par === 'emplacement') {
      const E = Object.entries(l.parEmpl || {}).filter(([, q]) => q);
      if (!E.length && l.chezClients > 0) met('Chez les clients', { ...l, ici: l.chezClients });
      for (const [e, q] of E) met(e, { ...l, ici: q });
      if (E.length && l.chezClients > 0) met('Chez les clients', { ...l, ici: l.chezClients });
    } else if (par === 'fournisseur') met(l.fournisseur || 'Sans fournisseur', l);
    else met(catNom(l.categorie), l);
  }
  const ordre = par === 'categorie' ? k => CATEGORIES.findIndex(c => c.nom === k) : par === 'emplacement' ? k => { const i = EMPLACEMENTS.indexOf(k); return k === 'Chez les clients' ? 998 : k === NON_RANGE ? 999 : i < 0 ? 500 : i; } : () => 0;
  return [...G].sort((a, b) => ordre(a[0]) - ordre(b[0]) || a[0].localeCompare(b[0], 'fr')).map(([nom, L]) => ({ nom, lignes: L.sort((x, y) => x.nom.localeCompare(y.nom, 'fr')) }));
}

/* ---------- bons : du formulaire (vérifié) aux effets sur le stock ---------- */
/* sortie / perte : prise dans l'emplacement dit, sinon dans ceux qui en ont le plus */
function prelever(qte, parEmpl = {}, voulu = '') {
  if (voulu) return [{ emplacement: voulu, delta: -qte }];
  const E = Object.entries(parEmpl).filter(([, q]) => q > 0).sort((a, b) => b[1] - a[1]);
  const out = []; let reste = qte;
  for (const [e, q] of E) { if (reste <= 0) break; const p = Math.min(q, reste); out.push({ emplacement: e, delta: -p }); reste = Math.round((reste - p) * 100) / 100; }
  if (reste > 0) out.push({ emplacement: E[0]?.[0] || NON_RANGE, delta: -reste });
  return out;
}

/* body : { type, date, fournisseur, devisId, remarque, lignes: [{ articleId, qte, emplacement, vers, casse }] } → { bon } ou { erreur } */
/* facture ou bon déjà enregistré ? (Jean-Luc 2026-12-06 : pas de doublon quand on scanne deux fois)
   même numéro de document (et même fournisseur s'il est connu), sinon même fournisseur + même date + mêmes lignes.
   Jean-Luc 2026-12-09 : une facture Metro a plusieurs pages (« PAGE : 2/4 », « 3/4 ») avec le MÊME numéro :
   une AUTRE page s'ajoute au bon déjà commencé (suiteBon) ; seule la MÊME page renvoyée est un doublon
   (même n° + même page, ou mêmes produits). */
const numDoc = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(^|[A-Z])0+(?=\d)/g, '$1');
/* « PAGE : 2/4 », « p. 2 sur 4 », « 2 » → « 2/4 » / « 2 » ; rien de lisible → '' */
function pageNorm(p) {
  const m = String(p ?? '').match(/(\d{1,3})\s*(?:\/|sur|of|de)\s*(\d{1,3})/i) || String(p ?? '').match(/^\D{0,8}(\d{1,3})\D{0,4}$/);
  if (!m) return ''; const n = +m[1], t = m[2] ? +m[2] : 0;
  return n > 0 && (!t || n <= t) ? (t ? `${n}/${t}` : String(n)) : '';
}
const pageNum = p => String(p || '').split('/')[0];
const pagesDe = b => [...new Set([...(b.pages || []), ...(b.pageDoc ? [b.pageDoc] : []), ...(b.lignes || []).map(l => l.page)].map(pageNorm).filter(Boolean))];
function comparerDoc(bon = {}, bons = []) {
  if (bon.type && bon.type !== 'entree') return null;
  const art = l => l.articleId || cle(l.nouveau?.nom || l.nom || '');
  const sig = L => (L || []).map(l => `${art(l)}:${Number(l.qte) || 0}`).sort().join('|');
  const f = cle(bon.fournisseur || ''), n = numDoc(bon.numeroDoc), s0 = sig(bon.lignes), P0 = pagesDe(bon);
  for (const b of [...bons].reverse()) {
    if (!b || b.annule || b.type !== 'entree') continue;
    const fb = cle(b.fournisseur || ''), memeF = !f || !fb || f === fb;
    const info = (raison, suite) => ({ id: b.id, numero: b.numero, date: b.date, fournisseur: b.fournisseur || '', numeroDoc: b.numeroDoc || '', par: b.par || '', pages: pagesDe(b), raison, ...(suite ? { suite: true } : {}) });
    if (n && n.length >= 3 && numDoc(b.numeroDoc) === n && memeF) {
      const P = pagesDe(b), deja = P0.filter(p => P.some(q => pageNum(q) === pageNum(p)));
      if (deja.length) return info(`même n° de document (${b.numeroDoc}) et même page (${deja.join(', ')})`);
      /* mêmes produits que le bon entier ou qu'une de ses pages déjà lues */
      const parPage = {}; for (const l of b.lignes || []) (parPage[pageNorm(l.page) || '?'] ||= []).push(l);
      if (s0 && (s0 === sig(b.lignes) || Object.values(parPage).some(L => sig(L) === s0))) return info(`même n° de document (${b.numeroDoc}) et mêmes produits`);
      /* sans numéro de page lisible : la moitié des produits déjà sur le bon = la même page relue */
      if (!P0.length) { const A = new Set((b.lignes || []).map(art)), L0 = (bon.lignes || []).map(art).filter(Boolean); if (!L0.length || L0.filter(a => A.has(a)).length * 2 >= L0.length) return info(`même n° de document (${b.numeroDoc})`); }
      return info('autre page du même document', true);
    }
    if (f && f === fb && bon.date && bon.date === b.date && s0 && s0 === sig(b.lignes)) return info('même fournisseur, même date et mêmes produits');
  }
  return null;
}
function doublonBon(bon = {}, bons = []) { const r = comparerDoc(bon, bons); return r && !r.suite ? r : null; }
/* autre page d'un document déjà commencé → le bon où l'ajouter */
function suiteBon(bon = {}, bons = []) { const r = comparerDoc(bon, bons); return r?.suite ? r : null; }
function preparerBon(body = {}, { articles = [], bons = [], emplacements = EMPLACEMENTS, aujourdhui = '' } = {}) {
  const type = TYPES[body.type] ? body.type : null;
  if (!type) return { erreur: 'Choisissez : entrée, sortie, retour, perte, déplacement ou inventaire.' };
  const date = dateOk(body.date) ? body.date : aujourdhui;
  const byId = new Map(articles.map(a => [a.id, a])), S = calculer(bons), lignes = [];
  const emplOk = e => nomEmplacement(e, emplacements);
  for (const [i, l0] of (Array.isArray(body.lignes) ? body.lignes : []).slice(0, 200).entries()) {
    const a = byId.get(String(l0?.articleId || ''));
    if (!a) return { erreur: `Ligne ${i + 1} : choisissez l’article dans la liste.` };
    const qte = qteOk(l0.qte), casse = qteOk(l0.casse) || 0;
    if (type !== 'inventaire' && !(qte > 0) && !(type === 'retour' && casse > 0)) return { erreur: `${a.nom} : indiquez une quantité.` };
    if (type === 'inventaire' && qte == null) return { erreur: `${a.nom} : indiquez la quantité comptée (0 s’il n’y en a plus).` };
    const x = S[a.id] || { parEmpl: {}, client: 0, parDevis: {} };
    /* endroit où le produit EST déjà (nom exact gardé) : avant, « Frigo positif » devenait « Frigo Positif » et le comptage à 0
       visait un autre nom, le stock restait (Jean-Luc 2026-12-07 : « ça revient encore à 20 ») */
    const e0 = s(l0.emplacement, 60).trim(), K = Object.keys(x.parEmpl || {}), dejaLa = e0 ? K.find(y => y === e0) || K.find(y => cleEmpl(y) === cleEmpl(e0)) : '';
    const empl = dejaLa || emplOk(l0.emplacement) || (type === 'entree' || type === 'retour' ? a.emplacement || NON_RANGE : '');
    let effets = [], client = 0;
    if (type === 'entree') effets = [{ emplacement: empl, delta: qte }];
    else if (type === 'sortie' || type === 'perte') { effets = prelever(qte, x.parEmpl, empl); if (type === 'sortie' && a.location) client = qte; }
    else if (type === 'retour') { effets = qte > 0 ? [{ emplacement: empl, delta: qte }] : []; client = -Math.min(qte + casse, body.devisId ? (x.parDevis[body.devisId] || qte + casse) : Math.max(x.client, qte + casse)); }
    else if (type === 'deplacement') {
      const vers = emplOk(l0.vers); if (!vers) return { erreur: `${a.nom} : dites vers quel emplacement il part.` };
      effets = [...prelever(qte, x.parEmpl, empl), { emplacement: vers, delta: qte }];
    } else if (type === 'inventaire') {
      const e = empl || a.emplacement || Object.keys(x.parEmpl)[0] || NON_RANGE, avant = x.parEmpl[e] || 0, delta = Math.round((qte - avant) * 100) / 100;
      effets = delta ? [{ emplacement: e, delta }] : []; lignes.push({ articleId: a.id, nom: a.nom, unite: a.unite, qte, avant, emplacement: e, effets }); continue;
    }
    lignes.push({ articleId: a.id, nom: a.nom, unite: a.unite, categorie: a.categorie, qte: qte || 0, ...(casse ? { casse } : {}), ...(type === 'entree' && qteOk(l0.prixHt) > 0 ? { prixHt: qteOk(l0.prixHt) } : {}), ...(type === 'entree' && pageNorm(l0.page) ? { page: pageNorm(l0.page) } : {}), emplacement: empl || effets.map(e => e.emplacement).filter((v, j, t) => t.indexOf(v) === j && v).join(', '), ...(type === 'deplacement' ? { vers: emplOk(l0.vers) } : {}), effets, ...(client ? { client } : {}) });
  }
  if (!lignes.length) return { erreur: 'Ajoutez au moins un article.' };
  return { bon: { type, date, fournisseur: s(body.fournisseur, 60), devisId: s(body.devisId, 60), devisNumero: s(body.devisNumero, 40), client: s(body.client, 120), adresse: s(body.adresse, 300), tel: s(body.tel, 30), remarque: s(body.remarque, 600), phrase: s(body.phrase, 1200), source: ['voix', 'photo', 'ecran', 'auto', 'commande', 'barbara'].includes(body.source) ? body.source : 'ecran', ...(s(body.numeroDoc, 40) ? { numeroDoc: s(body.numeroDoc, 40) } : {}), ...(type === 'entree' && pagesDe(body).length ? { pages: pagesDe(body) } : {}), lignes } };
}

/* sortie d'une commande (bouton, ou automatique le jour de l'événement) */
const bonSortieCommande = (c, source = 'commande') => ({ type: 'sortie', date: c.date, devisId: c.devisId, devisNumero: c.numero, client: c.client, adresse: c.adresse || '', tel: c.tel || '', source, lignes: c.besoins.map(b => ({ articleId: b.articleId, qte: b.qte })) });
/* retour de tout le matériel d'une commande (casse à 0 : à corriger avant de valider) */
const bonRetourCommande = c => ({ type: 'retour', devisId: c.devisId, devisNumero: c.numero, client: c.client, adresse: c.adresse || '', tel: c.tel || '', lignes: c.chez.map(x => ({ articleId: x.articleId, qte: x.qte, casse: 0 })) });

/* ---------- la voix : phrase → proposition à vérifier ---------- */
/* seulement les articles qui ressemblent à la phrase (l'IA lit moins = moins cher et plus juste) */
function articlesProches(phrase, articles = [], max = 80) {
  const M = cle(phrase).split(' ').filter(m => m.length > 2).map(m => m.replace(/(s|x)$/, ''));
  if (articles.length <= max) return articles;
  const note = a => { const A = cle(`${a.nom} ${a.fournisseur || ''}`).split(' ').map(m => m.replace(/(s|x)$/, '')); return M.filter(m => A.some(x => x === m || (m.length >= 4 && (x.startsWith(m) || m.startsWith(x))))).length; };
  return articles.map(a => [a, note(a)]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).slice(0, max).map(([a]) => a);
}

function promptDictee({ phrase, articles, emplacements, fournisseurs, aujourdhui, commandes: cmd = [], photos = 0 }) {
  const L = articles.map(a => `${a.id} | ${a.nom} | ${catNom(a.categorie)} | ${a.unite}${a.fournisseur ? ' | ' + a.fournisseur : ''}${a.emplacement ? ' | rangé : ' + a.emplacement : ''}`).join('\n');
  const C = cmd.slice(0, 30).map(c => `${c.devisId} | ${c.numero} | ${c.client} | ${c.date}${c.sorti ? ' | déjà sortie' : ''}`).join('\n');
  return `Tu tiens le stock de Magnolia Traiteur (traiteur en Île-de-France). Un membre de l'équipe parle à son téléphone pour dire ce qui entre ou sort du stock. Aujourd'hui : ${aujourdhui}.
${phrase ? `Phrase dictée (reconnaissance vocale, peut contenir des fautes) : « ${phrase} »` : 'Aucune phrase : seulement la ou les photos.'}
${photos ? `${photos > 1 ? `${photos} photos jointes` : 'Une photo jointe'} : facture, bon de livraison ou bon de commande d'un fournisseur (scan ou photo de téléphone). Lis-y CHAQUE ligne de produit : c'est une ENTRÉE de stock (sauf si la phrase dit autre chose). Prends le fournisseur, la date et le numéro du document (n° de facture ou de bon de livraison, dans "numeroDoc"). Une facture peut avoir plusieurs pages avec le même numéro : mets dans "pages" le numéro de page imprimé sur chaque photo (« PAGE : 2/4 » → "2/4") et, sur chaque ligne, la page où elle est écrite ("page"). Le total et la TVA ne sont que sur la dernière page : ne les compte jamais comme des produits. Quantité = nombre d'unités livrées (colonne quantité / colis × unités si c'est clair) ; si un prix d'achat unitaire HT est lisible, mets-le dans "prixHt" (nombre en euros). Ignore les lignes de consigne, de remise, de frais de livraison et les totaux. La phrase, si elle existe, complète la photo (ex. l'emplacement : « tout au congélateur 5 »).
` : ''}
Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"type":"entree|sortie|retour|perte|deplacement|inventaire|question","date":"AAAA-MM-JJ","fournisseur":"","numeroDoc":"","pages":[],"devisId":"","lignes":[{"articleId":"","nouveau":null,"qte":0,"emplacement":"","vers":"","casse":0,"prixHt":null,"page":""}],"question":{"article":"","gout":"","categorie":"","emplacement":"","fournisseur":""},"reponse":"phrase courte au vouvoiement, lue à voix haute (15 mots max)"}

Règles :
- type : "entree" = achat ou livraison reçue (« on a reçu », « j'ai acheté », « livraison Metro ») ; "sortie" = produit utilisé ou parti sur une prestation ; "retour" = matériel revenu d'une prestation (« les verres de Dupont sont revenus, 3 cassés » → casse) ; "perte" = cassé, périmé, jeté ; "deplacement" = changé d'endroit (emplacement → vers) ; "inventaire" = « on a compté », « il reste exactement » ; "question" = on demande ce qu'il y a en stock (« combien il reste de Coca ? », « qu'est-ce qu'il y a dans le congélateur 4 ? ») : remplis "question" avec ce qui est demandé et laisse "lignes" vide.
- articleId : l'identifiant exact d'un article de la liste ci-dessous (le plus proche ; « coca » = Coca-Cola…). Si aucun ne correspond vraiment, articleId vide et "nouveau":{"nom":"Nom propre de l'article","categorie":"${CAT_IDS.join('|')}","unite":"bouteille, carton, pièce, kg…"}. Ce qui sert à cuisiner (sel, poivre, huile, vinaigre, farine, sucre, épices, beurre de cuisine…) = categorie "cuisine" ; le matériel de la maison (ordinateur, bureau, frigo du personnel…) = "entreprise".
- qte : un nombre. « deux packs de 6 » = 12 si l'unité de l'article est la bouteille. « une palette », « un carton » sans nombre de pièces : garde l'unité dite dans "nouveau.unite" ou mets la quantité en cartons si l'article est compté en cartons.
- emplacement : si la phrase en parle, le nom EXACT d'un emplacement existant (« congèle quatre », « congélateur 4 » ou « congel 4 » = « Congel 4 » ; « frigo positif 2 » = « Frigo positif 2 ») : ${emplacements.join(', ')}. Si c'est un endroit qui n'existe pas encore, crée son nom court et propre, du plus grand au plus petit, séparé par « · » (« congélateur 14 » = « Congel 14 » ; « local 2, étagère 10 » = « Local 2 · Étagère 10 »). Sinon vide.
- question « où est… ? », « on cherche le sel » : type "question" avec question.article = le produit cherché.
- question sur le goût : « quels sont les plateaux sucrés ? », « les desserts », « ce qu'on a de sucré » → question.gout = "sucre" ; « les produits salés », « les canapés salés » → question.gout = "sale". Le mot sucré / salé ne va JAMAIS dans question.article (« plateaux sucrés » → article "plateau", gout "sucre" ; « desserts » → article vide, gout "sucre"). « du sucre » (le produit) reste article "sucre".
- fournisseur : un nom de cette liste si possible : ${fournisseurs.join(', ')}. Sinon le nom entendu, ou vide.
- prixHt : le prix d'achat HORS TAXES à l'unité s'il est dit (« à 1,20 la bouteille » = 1.2 ; « le carton de 6 à 12 euros » compté en bouteilles = 2). Sinon null.
- date : la date dite (« hier », « lundi »), sinon aujourd'hui.
- devisId : pour une sortie ou un retour lié à une commande, l'identifiant de la commande (liste ci-dessous) dont le client ou le numéro est cité ; sinon vide.
- reponse : résume ce que tu as compris (ex. « 24 Coca-Cola au Frigo 4, de chez Metro. Je valide ? »).

Articles du stock (id | nom | catégorie | unité | fournisseur | rangé) :
${L || '(aucun article proche : utilise "nouveau")'}

Commandes en cours (id | numéro | client | date) :
${C || '(aucune)'}`;
}

/* emplacement dit : celui de la liste s'il existe (« frigo 4 » = « Frigo 4 »), sinon un NOUVEL emplacement propre
   (Jean-Luc, 2026-12-06 : « congélateur 14 », « local 2, étagère 10 » se créent à la volée) */
function nomEmplacement(e, emplacements = EMPLACEMENTS) {
  const x = s(e, 60).replace(/[.;]+$/, ''); if (!x) return '';
  const k = cleEmpl(x), deja = emplacements.find(y => cleEmpl(y) === k); if (deja) return deja;
  return x.replace(/\s*[,/]\s*/g, ' · ').replace(/(^|\s|·\s)(\p{Ll})/gu, (m, a, l) => a + l.toUpperCase()).replace(/\b(Du|De|Des|La|Le|Les|Au|Aux|En)\b/g, m => m.toLowerCase()).replace(/^\p{Ll}/u, m => m.toUpperCase());
}
const nouveauxEmplacements = (lignes = [], emplacements = EMPLACEMENTS) => [...new Set(lignes.flatMap(l => [l.emplacement, l.vers]).filter(e => e && e !== NON_RANGE && !emplacements.some(y => cleEmpl(y) === cleEmpl(e)) && !/,/.test(e)))];

/* réponse de l'IA → proposition propre (tout est revérifié) ; rien n'est enregistré */
function lireDictee(r = {}, { articles = [], emplacements = EMPLACEMENTS, fournisseurs = FOURNISSEURS, aujourdhui = '', commandes: cmd = [] } = {}) {
  const byId = new Map(articles.map(a => [a.id, a])), byNom = new Map(articles.map(a => [cle(a.nom), a]));
  const type = TYPES[r.type] ? r.type : r.type === 'question' ? 'question' : 'entree';
  const empl = e => nomEmplacement(e, emplacements);
  const four = f => { const x = s(f, 60); return !x ? '' : fournisseurs.find(y => cle(y) === cle(x)) || x.replace(/(^|\s)\S/g, m => m.toUpperCase()); };
  const lignes = (Array.isArray(r.lignes) ? r.lignes : []).slice(0, 60).map(l => {
    let a = byId.get(String(l?.articleId || '')) || byNom.get(cle(l?.nouveau?.nom || ''));
    const nouveau = !a && l?.nouveau?.nom ? { nom: s(l.nouveau.nom, 140).replace(/^\S/, m => m.toUpperCase()), categorie: CAT_IDS.includes(l.nouveau.categorie) ? l.nouveau.categorie : 'autre', unite: s(l.nouveau.unite, 30) || 'unité' } : null;
    if (!a && !nouveau) return null;
    return { articleId: a?.id || '', ...(nouveau ? { nouveau } : {}), nom: a?.nom || nouveau.nom, unite: a?.unite || nouveau.unite, qte: qteOk(l.qte) ?? 0, emplacement: empl(l.emplacement), vers: empl(l.vers), casse: qteOk(l.casse) || 0, ...(qteOk(l.prixHt) > 0 ? { prixHt: qteOk(l.prixHt) } : {}), ...(pageNorm(l.page) ? { page: pageNorm(l.page) } : {}) };
  }).filter(Boolean);
  const pages = pagesDe({ pages: Array.isArray(r.pages) ? r.pages.slice(0, 20) : r.pages ? [r.pages] : [], pageDoc: r.pageDoc, lignes });
  const c = cmd.find(x => x.devisId === r.devisId);
  const q = r.question || {};
  return { type, date: dateOk(r.date) ? r.date : aujourdhui, fournisseur: four(r.fournisseur), numeroDoc: s(r.numeroDoc, 40), ...(pages.length ? { pages } : {}), devisId: c?.devisId || '', devisNumero: c?.numero || '', client: c?.client || '', adresse: c?.adresse || '', tel: c?.tel || '', lignes,
    ...(type === 'question' ? { question: goutQuestion({ article: s(q.article, 80), gout: q.gout === 'sale' || q.gout === 'sucre' ? q.gout : '', categorie: CAT_IDS.includes(q.categorie) ? q.categorie : '', emplacement: empl(q.emplacement), fournisseur: four(q.fournisseur) }) } : {}), reponse: s(r.reponse, 200) };
}

/* « dans le Frigo 4 », « au Local 2 · Étagère 10 », « sur l'Étagère 3 », « dans la Cave » */
const aOuDans = e => { const n = cle(e); return /^(etagere|rayon|palette)/.test(n) ? 'sur l’' + e : /^(local|stockage|camion|frigo|congel|bac|carton)/.test(n) ? (/^(local)/.test(n) ? 'au ' : 'dans le ') + e : /^(piece|cave|chambre|reserve)/.test(n) ? 'dans la ' + e : 'à « ' + e + ' »'; };

/* Salé / sucré par l'IA (Jean-Luc 2026-12-07 : baklavas, canelés, petits fours classés salés) : la liste de mots ne connaît pas tout,
   l'IA classe d'après le nom (et la marque) ; le choix fait à la main gagne toujours */
function promptGout(L) {
  return `Tu aides un traiteur à classer ses produits alimentaires en stock : SALÉ ou SUCRÉ.
Pour chaque produit ci-dessous (id | nom | fournisseur | catégorie), dis s'il est salé ou sucré. Un plateau ou assortiment de pâtisseries, petits fours sucrés, macarons, baklavas, canelés, mignardises, tropéziennes, fruits, desserts = "sucre". Canapés, verrines, wraps, mini-burgers, fromages, charcuterie, petits fours salés = "sale". Si le nom est un nom de gamme peu clair (ex. « Aquarelle », « Symphonie »), décide d'après ce que vend habituellement ce fournisseur sous ce nom ; mais si le nom dit « salé », c'est salé.
${L.map(a => `${a.id} | ${a.nom} | ${a.fournisseur || ''} | ${a.categorie}`).join('\n')}
Réponds UNIQUEMENT avec un objet JSON {"id": "sale" ou "sucre", ...}, sans texte autour.`;
}
function lireGout(r, L) {
  const ids = new Set(L.map(a => a.id)), out = {};
  for (const [id, g] of Object.entries(r && typeof r === 'object' ? r : {})) if (ids.has(id) && (g === 'sale' || g === 'sucre')) out[id] = g;
  return out;
}
/* « plateaux sucrés », « desserts », « produits salés » restés dans l'article : on en fait le goût (le sucre, produit, reste un article) */
function goutQuestion(q = {}) {
  const brut = String(q.article || '').toLowerCase(), a = cle(brut);
  /* « sucré » avec accent, ou « plateaux sucres » (un nom avant) = le goût ; « sucre », « du sucre » seul = le produit */
  const apresNom = m => new RegExp(`\\b(?!(du|de|le|la|les|des|en|au|un|une|sans|avec)\\b)[a-z]{3,}\\s+${m}\\b`).test(a);
  if (!q.gout) {
    if (/sucr(é|ée|és|ées)(?![a-z])/.test(brut) || apresNom('sucree?s?') || /^(les )?desserts?$/.test(a)) q.gout = 'sucre';
    else if (/sal(é|ée|és|ées)(?![a-z])/.test(brut) || apresNom('salee?s?')) q.gout = 'sale';
  }
  if (q.gout) q.article = a.replace(/\b(sucree?s?|salee?s?|produits?|choses?|articles?|desserts?|trucs?|les|des|de|du|quels?|quelles?|sont|est|ce|qu|que|on|a|il|y|nous|stock|en|dans|le|la|avons|reste|restent)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return q;
}
/* question posée à la voix : la réponse vient du VRAI stock (jamais inventée par l'IA) */
function repondre(q = {}, lignes = [], sansRepli = false) {
  let L = lignes.filter(l => l.enStock || l.chezClients || l.reserve);
  const titre = [];
  if (q.article) { const M = cle(q.article).split(' ').filter(m => m.length > 2).map(m => m.replace(/(s|x)$/, '')); const plat = c => /^plateau/.test(c || ''); /* « les plateaux sucrés » : aussi les produits des catégories plateaux */ L = L.filter(l => M.every(m => cle(l.nom).split(' ').some(x => x.startsWith(m) || (x.length > 2 && m.startsWith(x.replace(/(s|x)$/, '')))) || (m === 'plateau' && (plat(l.categorie) || (l.autresCats || []).some(plat))))); titre.push(q.article); }
  if (q.gout === 'sale' || q.gout === 'sucre') { L = L.filter(l => (l.gout || goutDe(l)) === q.gout && (l.categorie !== 'cuisine' || q.categorie === 'cuisine')); /* ingrédients (sucre, sel) : pas des produits sucrés / salés */ titre.push(q.gout === 'sucre' ? 'sucré' : 'salé'); }
  if (q.categorie) { L = L.filter(l => l.categorie === q.categorie); titre.push(catNom(q.categorie).toLowerCase()); }
  if (q.fournisseur) { L = L.filter(l => cle(l.fournisseur) === cle(q.fournisseur)); titre.push('de chez ' + q.fournisseur); }
  if (q.emplacement) { L = L.filter(l => (l.parEmpl || {})[q.emplacement] > 0).map(l => ({ ...l, ici: l.parEmpl[q.emplacement] })); titre.push('dans ' + q.emplacement); }
  /* « quel est le stock global ? » (Jean-Luc, 2026-12-06) : on n'énumère pas 500 produits, on demande d'abord la catégorie */
  if (!q.article && !q.gout && !q.categorie && !q.fournisseur && !q.emplacement && L.length > 6) {
    const n = new Map(); for (const l of L) n.set(l.categorie || 'autre', (n.get(l.categorie || 'autre') || 0) + 1);
    const choix = CATEGORIES.filter(c => n.has(c.id)).map(c => ({ categorie: c.id, nom: c.nom, ico: c.ico, n: n.get(c.id) }));
    return { texte: `Il y a ${L.length} articles en stock. Quelle catégorie voulez-vous voir ? ${choix.map(c => c.nom.toLowerCase()).join(', ')}.`, lignes: [], choix };
  }
  if (!L.length) {
    /* rien en stock, mais l'article est connu avec un endroit habituel : on dit où il se range */
    /* sansRepli : l'essai sur une seule ligne ne relance jamais ce repli (sinon boucle sans fin : « Maximum call stack size exceeded », Jean-Luc 2026-12-06) */
    const conn = q.article && !q.emplacement && !sansRepli ? lignes.filter(l => l.emplacementHabituel && repondre({ article: q.article }, [{ ...l, enStock: 1 }], true).lignes.length) : [];
    if (conn.length) return { texte: `Plus de stock. ${conn.slice(0, 3).map(l => `${l.nom} se range ${aOuDans(l.emplacementHabituel)}`).join(' ; ')}.`, lignes: conn.map(l => l.id) };
    return { texte: `Il n’y a rien en stock${titre.length ? ' pour ' + titre.join(', ') : ''}.`, lignes: [] };
  }
  /* « où est le sel ? » : la réponse commence par l'endroit */
  if (q.article && !q.emplacement && L.length <= 3) return { texte: L.map(l => { const E = Object.entries(l.parEmpl || {}).filter(([, n]) => n > 0); return `${l.nom} : ${E.length ? E.map(([e, n]) => e === NON_RANGE ? `${qteTxt(n, l.unite)}, endroit pas encore noté` : `${aOuDans(e)} (${qteTxt(n, l.unite)})`).join(', et ') : 'plus rien en stock'}${l.chezClients ? `, et ${nb(l.chezClients)} chez les clients` : ''}${l.reserve ? `, dont ${nb(l.reserve)} réservé${l.reserve > 1 ? 's' : ''} pour des commandes` : ''}`; }).join('. ') + '.', lignes: L.map(l => l.id) };
  const un = l => `${qteTxt(l.ici ?? l.enStock, l.unite)} ${l.nom}${l.ici == null && Object.keys(l.parEmpl || {}).length ? ' (' + Object.entries(l.parEmpl).map(([e, n]) => `${nb(n)} ${e}`).join(', ') + ')' : ''}${l.reserve ? `, dont ${nb(l.reserve)} réservé${l.reserve > 1 ? 's' : ''}` : ''}`;
  const top = L.slice(0, 6).map(un);
  return { texte: (L.length === 1 ? 'En stock : ' : `${L.length} articles : `) + top.join(' ; ') + (L.length > 6 ? ` ; et ${L.length - 6} autres.` : '.'), lignes: L.map(l => l.id) };
}

/* ---------- documents A4 ---------- */
const STYLE = `@page{size:A4 portrait;margin:12mm 11mm}*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#e9e4d8;font-family:Jost,'Helvetica Neue',Arial,sans-serif;color:#1d2a24;font-size:10pt;line-height:1.35}
.barre{position:sticky;top:0;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;padding:10px;background:#1d3b2f}.barre button,.barre a{font:600 15px Jost,sans-serif;border:0;border-radius:999px;padding:10px 20px;cursor:pointer;background:#c9a56b;color:#1d3b2f;text-decoration:none}.barre .g{background:transparent;color:#f4efe3;border:1px solid rgba(244,239,227,.5)}
.pg{width:210mm;min-height:297mm;padding:12mm 11mm;margin:14px auto;background:#fff;box-shadow:0 4px 22px rgba(0,0,0,.16)}
header{display:flex;align-items:center;gap:4mm;border-bottom:.6mm solid #b08a4f;padding-bottom:3mm;margin-bottom:4mm}header img{height:14mm;max-width:30mm;object-fit:contain}
h1{font-size:16pt;margin:0;color:#1d3b2f;letter-spacing:.03em}.st{margin:1mm 0 0;color:#5b4a2e}.rf{margin-left:auto;text-align:right;font-size:8.5pt;color:#6b6f68}.rf b{display:block;font-size:11pt;color:#1d3b2f}
.infos{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm;margin-bottom:4mm}.infos div{border:.3mm solid #d9cfbb;border-radius:2mm;padding:2mm 3mm;background:#fbf8f1}.infos i{display:block;font-style:normal;font-size:7.5pt;text-transform:uppercase;letter-spacing:.08em;color:#b08a4f}
table{width:100%;border-collapse:collapse}th{font-size:8pt;text-transform:uppercase;letter-spacing:.06em;color:#fff;background:#1d3b2f;text-align:left;padding:2mm}td{padding:2mm;border-bottom:.3mm solid #e4dccb;vertical-align:top}td.q{text-align:right;white-space:nowrap;font-weight:600}tr:nth-child(even) td{background:#fbf8f1}
h2{font-size:12pt;color:#1d3b2f;margin:5mm 0 2mm;border-left:1.2mm solid #c9a56b;padding-left:2mm}.cb{display:inline-block;width:4.2mm;height:4.2mm;border:.4mm solid #1d3b2f;border-radius:.8mm;vertical-align:-1mm}
.sig{display:grid;grid-template-columns:1fr 1fr;gap:6mm;margin-top:8mm}.sig div{border:.3mm solid #b08a4f;border-radius:2mm;height:26mm;padding:2mm 3mm;font-size:8.5pt;color:#6b6f68}
.rq{margin-top:4mm;padding:2mm 3mm;border-left:1mm solid #c9a56b;background:#fbf8f1}.bas{color:#b4412f;font-weight:600}.pied{margin-top:6mm;font-size:8pt;color:#8a8d85;text-align:center}
@media print{body{background:#fff}.barre{display:none}.pg{margin:0;box-shadow:none;width:auto;min-height:0;padding:0}}`;
const dateLong = d => dateOk(d) ? new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
const tete = (titre, sous, R, num) => { const E = R?.entreprise || {}; return `<header>${E.logo ? `<img src="${esc(E.logo)}" alt="">` : '<img src="/brand/monogramme.svg" alt="">'}<div><h1>${esc(titre)}</h1><p class="st">${sous}</p></div><div class="rf">${num ? `<b>${esc(num)}</b>` : ''}${esc(E.raisonSociale || 'Magnolia Traiteur')}</div></header>`; };
const page = (titre, corps, retour) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(titre)}</title><link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600&display=swap" rel="stylesheet"><style>${STYLE}</style></head><body><div class="barre"><button onclick="print()">🖨 Imprimer</button>${retour ? `<a class="g" href="${esc(retour)}">← Revenir au back-office</a>` : ''}</div><div class="pg">${corps}</div></body></html>`;

function documentBon(b, { R = {}, retour = '' } = {}) {
  const T = TYPES[b.type] || TYPES.entree, inv = b.type === 'inventaire', ret = b.type === 'retour', dep = b.type === 'deplacement', px = b.lignes.some(l => l.prixHt);
  const eur = n => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' €';
  const rows = b.lignes.map((l, i) => `<tr><td>${i + 1}</td><td><span class="cb"></span> <b>${esc(l.nom)}</b></td><td class="q">${inv ? `${nb(l.avant)} → ${qteTxt(l.qte, l.unite)}` : qteTxt(l.qte, l.unite)}</td>${ret ? `<td class="q">${l.casse ? nb(l.casse) : '—'}</td>` : ''}${px ? `<td class="q">${l.prixHt ? eur(l.prixHt) : '—'}</td><td class="q">${l.prixHt ? eur(l.prixHt * l.qte) : '—'}</td>` : ''}<td>${esc(l.emplacement || '')}${dep ? ` → <b>${esc(l.vers)}</b>` : ''}</td></tr>`).join('');
  const qui = b.type === 'entree' ? ['Reçu par', 'Rangé par'] : b.type === 'sortie' ? ['Sorti par', 'Pris en charge par (livreur)'] : ret ? ['Rapporté par', 'Contrôlé par'] : ['Fait par', 'Vérifié par'];
  const corps = `${tete(T.nom, esc(dateLong(b.date)), R, b.numero)}
<div class="infos"><div><i>${b.type === 'entree' ? 'Fournisseur' : b.devisId ? 'Commande' : 'Motif'}</i>${esc(b.type === 'entree' ? b.fournisseur || '—' : b.devisId ? `${b.devisNumero || ''} · ${b.client || ''}` : b.remarque || '—')}</div><div><i>Saisi par</i>${esc(b.par || '—')}${b.source === 'voix' ? ' · 🎤 à la voix' : b.source === 'photo' ? ' · 📷 lu sur la facture' : b.source === 'auto' ? ' · automatique' : b.source === 'barbara' ? ' · 👩‍💼 demandé à Barbara' : ''}</div><div><i>Nombre d’articles</i>${b.lignes.length}</div>${b.numeroDoc ? `<div><i>N° du document</i>${esc(b.numeroDoc)}${b.pages?.length ? ` · page${b.pages.length > 1 ? 's' : ''} ${esc(b.pages.join(', '))}` : ''}</div>` : ''}</div>
<table><thead><tr><th>#</th><th>Article</th><th style="text-align:right">${inv ? 'Avant → compté' : 'Quantité'}</th>${ret ? '<th style="text-align:right">Cassé / perdu</th>' : ''}${px ? '<th style="text-align:right">Prix unitaire HT</th><th style="text-align:right">Total HT</th>' : ''}<th>Emplacement</th></tr></thead><tbody>${rows}</tbody>${px ? `<tfoot><tr><td colspan="4" style="text-align:right"><b>Total HT</b></td><td class="q">${eur(b.lignes.reduce((s0, l) => s0 + (l.prixHt || 0) * l.qte, 0))}</td><td></td></tr></tfoot>` : ''}</table>
${b.devisId && (b.adresse || b.tel) ? `<p class="rq"><i>${b.type === 'retour' ? 'Récupéré à' : 'Livré à'} :</i> ${esc(b.adresse || '—')}${b.tel ? ` · 📞 ${esc(b.tel)}` : ''}</p>` : ''}${b.remarque && (b.type === 'entree' || b.devisId) ? `<p class="rq">${esc(b.remarque)}</p>` : ''}${b.phrase ? `<p class="rq"><i>Phrase dite :</i> « ${esc(b.phrase)} »</p>` : ''}
<div class="sig"><div>${qui[0]} (nom et signature)</div><div>${qui[1]} (nom et signature)</div></div>
<p class="pied">${esc(T.nom)} ${esc(b.numero || '')} · enregistré le ${esc(new Date(b.at || Date.now()).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }))} · Gestion des stocks Magnolia</p>`;
  return page(`${T.nom} ${b.numero || ''}`, corps, retour);
}

/* ---------- Inventaire de fin d'année pour le comptable (Jean-Luc, 2026-12-06) ----------
   deux parties : les marchandises (le stock vendu ou loué) et l'équipement de l'entreprise (ordinateurs, bureaux, frigos…) */
const eurInv = n => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €';
function lignesInventaire(L, type = 'tout') {
  const garde = l => l.enStock > 0 && (type === 'tout' || (type === 'entreprise') === (l.categorie === 'entreprise'));
  const P = L.filter(garde).map(l => ({ ...l, valeur: Math.round((l.prixHt || 0) * l.enStock * 100) / 100 }))
    .sort((a, b) => CAT_IDS.indexOf(a.categorie) - CAT_IDS.indexOf(b.categorie) || a.nom.localeCompare(b.nom, 'fr'));
  const parts = [{ id: 'marchandises', nom: 'Stock de marchandises', L: P.filter(l => l.categorie !== 'entreprise') }, { id: 'entreprise', nom: 'Équipement de l’entreprise', L: P.filter(l => l.categorie === 'entreprise') }]
    .filter(x => x.L.length || type === x.id).map(x => ({ ...x, total: Math.round(x.L.reduce((s0, l) => s0 + l.valeur, 0) * 100) / 100, sansPrix: x.L.filter(l => !l.prixHt).length }));
  return { parts, total: Math.round(parts.reduce((s0, x) => s0 + x.total, 0) * 100) / 100 };
}
const ouTxt = l => Object.entries(l.parEmpl || {}).map(([e, q]) => `${e} : ${nb(q)}`).join(' · ');
function documentInventaire(L, { type = 'tout', R = {}, retour = '', aujourdhui = '', xlsx = '', valeurs = true } = {}) {
  const { parts, total } = lignesInventaire(L, type);
  const titre = type === 'entreprise' ? 'Inventaire de l’équipement de l’entreprise' : type === 'marchandises' ? 'Inventaire du stock de marchandises' : 'Inventaire de fin d’année';
  const corps = `${tete(titre, `au ${esc(dateLong(aujourdhui))}${valeurs ? ' · valeurs au prix d’achat HT' : ''}`, R, '')}
${xlsx ? `<p class="rq"><a href="${esc(xlsx)}">⬇ Télécharger en Excel</a></p>` : ''}
${parts.map(x => `<h2>${esc(x.nom)} <small>(${x.L.length})</small></h2><table><thead><tr><th>Catégorie</th><th>Article</th><th style="text-align:right">Quantité</th>${valeurs ? '<th style="text-align:right">Prix unitaire HT</th><th style="text-align:right">Valeur HT</th>' : ''}<th>Date d’achat</th><th>Où</th></tr></thead><tbody>${x.L.map(l => `<tr><td>${esc(catNom(l.categorie))}</td><td><b>${esc(l.nom)}</b>${l.fournisseur ? `<br><small>${esc(l.fournisseur)}</small>` : ''}</td><td class="q">${qteTxt(l.enStock, l.unite)}</td>${valeurs ? `<td class="q">${l.prixHt ? eurInv(l.prixHt) : '<b>à compléter</b>'}</td><td class="q">${eurInv(l.valeur)}</td>` : ''}<td>${l.dateAchat ? esc(dateLong(l.dateAchat)) : '—'}</td><td>${esc(ouTxt(l))}</td></tr>`).join('') || '<tr><td colspan="7">Rien pour l’instant.</td></tr>'}</tbody>${valeurs ? `<tfoot><tr><td colspan="4" style="text-align:right"><b>Total ${esc(x.nom.toLowerCase())}</b></td><td class="q"><b>${eurInv(x.total)}</b></td><td colspan="2">${x.sansPrix ? `${x.sansPrix} article${x.sansPrix > 1 ? 's' : ''} sans prix d’achat` : ''}</td></tr></tfoot>` : ''}</table>`).join('')}
${valeurs && parts.length > 1 ? `<p class="rq"><b>Total général : ${eurInv(total)} HT</b></p>` : ''}`;
  return page(titre, corps, retour);
}
function xlsxInventaire(L, { type = 'tout', aujourdhui = '', valeurs = true } = {}) {
  const { parts, total } = lignesInventaire(L, type);
  const lignes = [['Partie', 'Catégorie', 'Article', 'Quantité', 'Unité', 'Prix unitaire HT (€)', 'Valeur HT (€)', 'Date d’achat', 'Fournisseur', 'Où']];
  for (const x of parts) {
    for (const l of x.L) lignes.push([x.nom, catNom(l.categorie), l.nom, l.enStock, l.unite, l.prixHt || '', l.valeur, l.dateAchat || '', l.fournisseur || '', ouTxt(l)]);
    lignes.push(['', '', `Total ${x.nom.toLowerCase()}`, '', '', '', x.total, '', '', '']); lignes.push([]);
  }
  if (parts.length > 1) lignes.push(['', '', 'Total général', '', '', '', total, '', '', '']);
  lignes.push([], ['', '', `Inventaire au ${aujourdhui}, valeurs au prix d’achat HT`]);
  if (!valeurs) { /* sans prix ni valeur : réservés au propriétaire (Jean-Luc, 2027-01-01) */
    const nus = lignes.filter(l => l.length > 3 && !/^Total /.test(l[2])).map(l => l.filter((_, i) => i !== 5 && i !== 6));
    return ecrireXlsx([{ nom: 'Inventaire', largeurs: [24, 26, 44, 10, 12, 14, 20, 40], lignes: nus }]);
  }
  return ecrireXlsx([{ nom: 'Inventaire', largeurs: [24, 26, 44, 10, 12, 18, 16, 14, 20, 40], lignes }]);
}

function documentEtat(lignes, { par = 'categorie', filtre = '', R = {}, retour = '', aujourdhui = '' } = {}) {
  const G = grouper(lignes.filter(l => l.enStock || l.chezClients || l.reserve), par);
  const parTxt = { categorie: 'par catégorie', emplacement: 'par emplacement', fournisseur: 'par fournisseur' }[par] || '';
  const corps = `${tete('État du stock', `${esc(dateLong(aujourdhui))} · ${parTxt}${filtre ? ' · ' + esc(filtre) : ''}`, R, '')}
${G.map(g => `<h2>${esc(g.nom)} <small>(${g.lignes.length})</small></h2><table><thead><tr><th>Article</th><th>${par === 'emplacement' ? 'Catégorie' : 'Emplacements'}</th><th style="text-align:right">${par === 'emplacement' ? 'Ici' : 'En stock'}</th><th style="text-align:right">Réservé</th><th style="text-align:right">Disponible</th><th style="text-align:right">Compté</th></tr></thead><tbody>${g.lignes.map(l => `<tr><td><b>${esc(l.nom)}</b>${l.fournisseur && par !== 'fournisseur' ? `<br><small>${esc(l.fournisseur)}</small>` : ''}</td><td>${par === 'emplacement' ? esc(catNom(l.categorie)) : esc(Object.entries(l.parEmpl || {}).map(([e, q]) => `${e} : ${nb(q)}`).join(' · ')) + (l.chezClients ? `<br><small>chez les clients : ${nb(l.chezClients)}</small>` : '')}</td><td class="q">${qteTxt(l.ici ?? l.enStock, l.unite)}</td><td class="q">${l.reserve ? nb(l.reserve) : '—'}</td><td class="q${l.alerte ? ' bas' : ''}">${nb(l.dispo)}${l.alerte ? ' ⚠' : ''}</td><td class="q">______</td></tr>`).join('')}</tbody></table>`).join('') || '<p>Le stock est vide.</p>'}
<p class="pied">Réservé = commandé par un client (devis signé), pas encore sorti. Disponible = en stock − réservé. La colonne « Compté » sert à l’inventaire au stylo si besoin.</p>`;
  return page('État du stock', corps, retour);
}

/* ---------- routes du back-office (/api/admin/stocks…) ---------- */
function routes(A, { store, cat, ia, IAjson, wrap, sameSite, json, audit, log = console, aujourdhui, plateauxMetro = async () => [], kits = async () => [], peutStock = (req, res, next) => next(), photosEnLigne = null, alerter = async () => {}, brevo = null, plateauxRepas = async () => [], apresSortieBarbara = async () => {}, estProprio = () => false }) {
  /* valeur du stock : le propriétaire seulement (Jean-Luc, 2027-01-01), jamais par un lien « application », même à son nom */
  const voitValeur = ctx => !!ctx && !ctx.stockSeul && !!estProprio(ctx);
  A.use('/stocks', peutStock); /* droit « Gérer le stock » (Équipe & activité) */
  const GOURM = () => { try { return require('./gourmanding-compositions'); } catch { return []; } };
  const METRO = () => { try { return require('./metro-compositions'); } catch { return []; } };
  async function reglages() {
    const r = (await store.get('stock/reglages')) || {};
    const out = { emplacements: Array.isArray(r.emplacements) && r.emplacements.length ? r.emplacements : EMPLACEMENTS, fournisseurs: Array.isArray(r.fournisseurs) && r.fournisseurs.length ? r.fournisseurs : FOURNISSEURS, debut: r.debut || '', smsAlerte: s(r.smsAlerte, 300) };
    if (!out.debut) { out.debut = aujourdhui(); await store.set('stock/reglages', { ...r, ...out }); } /* mise en service : les commandes d'avant ne touchent pas au stock */
    /* une fois : Congel 1 à 12 en tête ; Frigo 1-5 et Congélateur 1-5 retirés s'ils sont vides */
    if (!(await store.get('_migr/stockCongel'))) {
      const S = calculer((await store.list('stockBons')).map(x => x.data).filter(Boolean)), occupe = new Set(Object.values(S).flatMap(x => Object.keys(x.parEmpl)));
      const reste = out.emplacements.filter(e => !CONGELS.includes(e) && (!ANCIENS_FROIDS.includes(e) || occupe.has(e)));
      out.emplacements = [...CONGELS, ...reste];
      await store.set('stock/reglages', { ...((await store.get('stock/reglages')) || r), emplacements: out.emplacements });
      await store.set('_migr/stockCongel', { at: new Date().toISOString(), gardes: reste.filter(e => ANCIENS_FROIDS.includes(e)) });
    }
    return out;
  }
  /* une seule fois (Jean-Luc, 2026-12-06) : on efface les essais (articles, bons, alertes, numéros, emplacements créés en essai)
     et on repart de tout le catalogue. Le catalogue lui-même n'est jamais modifié. */
  let repartEnCours = null;
  function repartirDuCatalogue() {
    return repartEnCours ||= (async () => {
      const n = { articles: 0, bons: 0 };
      for (const x of await store.list('stockArticles')) { await store.delete('stockArticles/' + x.id); n.articles++; }
      for (const x of await store.list('stockBons')) { await store.delete('stockBons/' + x.id); n.bons++; }
      for (const x of await store.list('stock')) if (x.id !== 'reglages') await store.delete('stock/' + x.id); /* alertes, compteurs de numéros */
      const c = await cat.get();
      const L = articlesDepuisCatalogue({ produits: c.produits, plateauxMetro: await plateauxMetro(), gourmanding: GOURM(), kits: await kits() });
      const at = new Date().toISOString();
      for (const a of L) await store.set('stockArticles/' + a.id, { ...a, creeLe: at });
      const r = (await store.get('stock/reglages')) || {};
      const fours = [...new Set([...FOURNISSEURS, ...L.map(a => a.fournisseur).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'fr'));
      await store.set('stock/reglages', { ...r, emplacements: EMPLACEMENTS, fournisseurs: fours, debut: aujourdhui() });
      await store.set('_migr/stockArticles', { at, n: L.length });
      await store.set('_migr/stockCatalogue1', { at, efface: n, crees: L.length });
      log.log?.(`[stocks] essais effacés (${n.articles} articles, ${n.bons} bons) ; ${L.length} articles repris de tout le catalogue`);
    })().finally(() => { repartEnCours = null; });
  }
  /* produits effacés du stock à la main : ils ne reviennent pas tout seuls (« Remettre dans le stock » les rappelle) */
  async function effaces() {
    let e = await store.get('stock/effaces');
    if (!e) { /* première fois : repris du journal d'activité */
      e = { ids: {} };
      for (const x of await store.list('_audit')) { const r = x.data; if (r?.op === 'stock : article effacé' && String(r.path || '').startsWith('stockArticles/')) e.ids[r.path.slice(13)] = r.resume || r.path.slice(13); }
      await store.set('stock/effaces', e);
    }
    return e;
  }
  async function noterEfface(id, nom) { const e = await effaces(); e.ids[id] = nom || id; await store.set('stock/effaces', e); }
  /* tout produit du catalogue absent du stock y est ajouté (Jean-Luc, 2026-12-06 : le champagne André Diligent manquait),
     sauf s'il a été effacé à la main ; au plus toutes les 10 minutes */
  let synchroAt = 0, plateauxVus = null;
  async function synchroCatalogue(L) {
    /* un plateau ajouté dans « Gestion des plateaux » entre dans le stock tout de suite */
    const pm = await store.get('metro/plateaux').catch(() => null), pmCle = pm ? `${pm.majLe || ''}|${(pm.plateaux || []).length}` : '';
    if (Date.now() - synchroAt < 10 * 60 * 1000 && pmCle === plateauxVus) return L;
    synchroAt = Date.now(); plateauxVus = pmCle;
    try {
      const c = await cat.get(), E = (await effaces()).ids, ids = new Set(L.map(a => a.id)), noms = new Set(L.filter(a => a.categorie !== 'entreprise').map(a => cle(a.nom)));
      const neufs = articlesDepuisCatalogue({ produits: c.produits, plateauxMetro: await plateauxMetro(), gourmanding: GOURM(), kits: await kits() })
        .filter(a => !ids.has(a.id) && !noms.has(cle(a.nom)) && !E[a.id]);
      const at = new Date().toISOString();
      for (const a of neufs) { await store.set('stockArticles/' + a.id, { ...a, creeLe: at }); L.push({ ...a, creeLe: at }); }
      if (neufs.length) { await store.set('_migr/stockSynchro', { at, n: neufs.length, noms: neufs.map(a => a.nom).slice(0, 200) }); log.log?.(`[stocks] ${neufs.length} produits du catalogue ajoutés au stock : ${neufs.slice(0, 20).map(a => a.nom).join(', ')}`); }
    } catch (e) { log.error?.('[stocks] synchro catalogue', e.message); }
    return L;
  }
  /* en tâche de fond : produits Gourmanding / Metro restés sans photo → recherche sur leur site (15 au plus par passage, chacun une seule fois) */
  let enLigneEnCours = false;
  async function chercherEnLigne(L) {
    if (enLigneEnCours) return; enLigneEnCours = true;
    try {
      const doc = (await store.get('stock/photosAuto')) || {}, vus = doc.enLigne || {};
      const four = a => [a.fournisseur, ...(a.fournisseurs || [])].map(f => norm(f || '')).join(' ');
      const A = L.filter(a => !a.photo && !a.masque && !Object.prototype.hasOwnProperty.call(vus, a.id) && /gourmandin|metro/.test(four(a))).slice(0, 15);
      if (!A.length) return;
      const poses = [];
      for (const a of A) {
        const f = four(a);
        let r = /gourmandin/.test(f) ? await photosEnLigne.gourmanding(a.nom) : null;
        if (!r && /metro/.test(f)) r = await photosEnLigne.metro(a.nom);
        vus[a.id] = r ? `${r.four} : ${r.produit}` : '';
        if (r) { const b = await store.get('stockArticles/' + a.id); if (b && !b.photo) { b.photo = r.photo; await store.set('stockArticles/' + a.id, b); poses.push({ nom: b.nom, produit: r.produit, four: r.four + ' (site)', at: new Date().toISOString() }); } }
      }
      const d2 = (await store.get('stock/photosAuto')) || {};
      await store.set('stock/photosAuto', { ...d2, enLigne: { ...(d2.enLigne || {}), ...vus }, poses: [...(d2.poses || []), ...poses].slice(-500) });
      log.log?.(`[stocks] photos cherchées sur les sites fournisseurs : ${A.length} produits, ${poses.length} trouvées`);
    } finally { enLigneEnCours = false; }
  }
  async function articles() {
    if (!(await store.get('_migr/stockCatalogue1'))) await repartirDuCatalogue();
    let L = (await store.list('stockArticles')).map(x => x.data).filter(Boolean);
    /* une fois : le matériel sono / animation repris du catalogue est relié à sa fiche, pour être réservé par les devis signés */
    if (L.length && !(await store.get('_migr/stockSonoRelie'))) {
      const c = await cat.get(), neufs = new Map(articlesDepuisCatalogue({ produits: c.produits }).filter(a => a.categorie === 'materiel' && a.produits?.length).map(a => [a.id, a.produits]));
      let n = 0;
      for (const a of L) if (a.origine === 'catalogue' && !(a.produits || []).length && neufs.has(a.id)) { a.produits = neufs.get(a.id); await store.set('stockArticles/' + a.id, a); n++; }
      await store.set('_migr/stockSonoRelie', { at: new Date().toISOString(), n });
    }
    /* une fois : photo du produit prise sur gourmanding.com pour les articles Gourmanding qui n'en ont pas (photo de l'endroit jamais touchée) */
    if (L.length && !(await store.get('_migr/stockPhotosGourmanding1'))) {
      const { poses, sans } = photosFournisseur(L, GOURM()), par = new Map(poses.map(x => [x.id, x.photo]));
      for (const a of L) if (par.has(a.id) && !a.photo) { const b = (await store.get('stockArticles/' + a.id)) || a; if (!b.photo) { b.photo = par.get(a.id); a.photo = b.photo; await store.set('stockArticles/' + a.id, b); } }
      await store.set('_migr/stockPhotosGourmanding1', { at: new Date().toISOString(), n: poses.length, sans });
      log.log?.(`[stocks] photos Gourmanding : ${poses.length} posées, ${sans.length} sans correspondance sûre${sans.length ? ' (' + sans.join(' ; ') + ')' : ''}`);
    }
    /* une fois : photo du produit prise sur shop.metro.fr pour les plateaux Metro sûrs (photo de l'endroit jamais touchée) */
    if (L.length && !(await store.get('_migr/stockPhotosMetro1'))) {
      const { poses, sans } = photosPlateauxMetro(L, await plateauxMetro(), METRO()), par = new Map(poses.map(x => [x.id, x.photo]));
      for (const a of L) if (par.has(a.id) && !a.photo) { const b = (await store.get('stockArticles/' + a.id)) || a; if (!b.photo) { b.photo = par.get(a.id); a.photo = b.photo; await store.set('stockArticles/' + a.id, b); } }
      await store.set('_migr/stockPhotosMetro1', { at: new Date().toISOString(), n: poses.length, poses: poses.map(x => `${x.id} ← ${x.produit}`), sans });
      log.log?.(`[stocks] photos Metro : ${poses.length} posées, ${sans.length} sans photo sûre${sans.length ? ' (' + sans.join(' ; ') + ')' : ''}`);
    }
    /* à chaque lecture : photo Gourmanding / Metro pour les produits sans photo pas encore essayés (rapprochement souple) */
    if (L.length) {
      const doc = (await store.get('stock/photosAuto')) || {}, essais = doc.version === VERSION_PHOTOS_AUTO ? doc.essais || {} : {};
      const R = photosAuto(L, { gourmanding: GOURM(), metro: METRO(), plateaux: await plateauxMetro(), deja: essais });
      if (R.poses.length || R.sans.length || doc.version !== VERSION_PHOTOS_AUTO) {
        const par = new Map(R.poses.map(x => [x.id, x]));
        for (const a of L) if (par.has(a.id) && !a.photo) { const b = (await store.get('stockArticles/' + a.id)) || a; if (!b.photo) { b.photo = par.get(a.id).photo; await store.set('stockArticles/' + a.id, b); } a.photo = b.photo; }
        for (const x of R.poses) essais[x.id] = `${x.four} : ${x.produit}`;
        for (const x of R.sans) essais[x.id] = ''; /* Gourmanding / Metro pas trouvé : pas réessayé à chaque lecture */
        const at = new Date().toISOString(), poses = [...(doc.version === VERSION_PHOTOS_AUTO ? doc.poses || [] : []), ...R.poses.map(x => ({ nom: (L.find(a => a.id === x.id) || {}).nom, produit: x.produit, four: x.four, at }))];
        await store.set('stock/photosAuto', { version: VERSION_PHOTOS_AUTO, at, essais, poses: poses.slice(-500) });
        if (R.poses.length) log.log?.(`[stocks] photos fournisseurs : ${R.poses.length} posées (${R.poses.map(x => `${x.id} ← ${x.produit}`).join(' ; ')})`);
      }
    }
    if (photosEnLigne && L.length) chercherEnLigne(L).catch(e => log.warn?.('[stocks] photos en ligne : ' + e.message));
    /* une fois : les plateaux achetés passent de « Frais » à « Plateaux cocktail et buffets » */
    if (L.length && !(await store.get('_migr/stockPlateauxCat'))) {
      let n = 0;
      for (const a of L) if (a.origine === 'plateaux achetés' && a.categorie === 'frais') { a.categorie = 'plateauxCocktail'; await store.set('stockArticles/' + a.id, a); n++; }
      await store.set('_migr/stockPlateauxCat', { at: new Date().toISOString(), n });
    }
    /* une fois (Jean-Luc 2026-12-06) : les plateaux cocktail achetés (Metro, Gourmanding…, gardés au congélateur) sont aussi dans « Congelé » */
    if (L.length && !(await store.get('_migr/stockPlateauxCongele'))) {
      let n = 0;
      for (const a of L) if (a.categorie === 'plateauxCocktail' && !(a.autresCats || []).includes('congele')) { a.autresCats = [...(a.autresCats || []), 'congele'].slice(0, 3); await store.set('stockArticles/' + a.id, a); n++; }
      await store.set('_migr/stockPlateauxCongele', { at: new Date().toISOString(), n });
    }
    /* une fois (Jean-Luc 2026-12-06 : « tous les plateaux en assortiment, on les achète congelés ») :
       chacun est à la fois dans « Plateaux cocktail et buffets » (principale) et dans « Congelé » */
    if (L.length && !(await store.get('_migr/stockPlateauxAssortiment'))) {
      const noms = [];
      for (const a of L) { const b = plateauAssortiment(a); if (b) { Object.assign(a, b); await store.set('stockArticles/' + a.id, a); noms.push(a.nom); } }
      await store.set('_migr/stockPlateauxAssortiment', { at: new Date().toISOString(), n: noms.length, total: L.filter(estPlateauAssortiment).length, noms: noms.slice(0, 200) });
      log.log?.(`[stocks] plateaux en assortiment rangés (Plateaux cocktail + Congelé) : ${noms.length}`);
    }
    /* une fois : spécialités commandées à l'extérieur retirées du stock (« Pas en stock chez nous », on peut les remettre) */
    if (L.length && !(await store.get('_migr/stockSpecialitesExt'))) {
      const c = await cat.get(), ext = (c.produits || []).filter(commandeExterieure), noms = new Set(ext.map(p => cle(String(p.titre || '').replace(/\*\*/g, '')))), slugs = new Set(ext.map(p => p.slug));
      const S = calculer(await bonsListe()), retires = [];
      for (const a of L) {
        if (a.masque || a.categorie === 'entreprise' || a.categorie === 'cuisine') continue;
        const lie = (a.produits || []).some(x => slugs.has(x.slug)) || (a.origine === 'catalogue' && noms.has(cle(a.nom)));
        if (!lie) continue;
        a.horsStock = true; a.masque = true; await store.set('stockArticles/' + a.id, a); retires.push(a.nom + ((S[a.id]?.total || 0) > 0 ? ' (avait du stock)' : ''));
      }
      await store.set('_migr/stockSpecialitesExt', { at: new Date().toISOString(), n: retires.length, noms: retires.slice(0, 400) });
      if (retires.length) log.log?.(`[stocks] ${retires.length} produits indiens, népalais, chinois, libanais et fruits de mer retirés du stock`);
    }
    if (L.length) L = await synchroCatalogue(L);
    if (!L.length && !(await store.get('_migr/stockArticles'))) {
      const c = await cat.get();
      L = articlesDepuisCatalogue({ produits: c.produits, plateauxMetro: await plateauxMetro(), gourmanding: GOURM(), kits: await kits() });
      for (const a of L) await store.set('stockArticles/' + a.id, { ...a, creeLe: new Date().toISOString() });
      await store.set('_migr/stockArticles', { at: new Date().toISOString(), n: L.length });
      log.log?.(`[stocks] ${L.length} articles repris du catalogue`);
    }
    return L.sort((a, b) => CAT_IDS.indexOf(a.categorie) - CAT_IDS.indexOf(b.categorie) || a.nom.localeCompare(b.nom, 'fr'));
  }
  const bonsListe = async () => (await store.list('stockBons')).map(x => x.data).filter(Boolean).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  /* une fois : prix TTC du catalogue recopiés dans la case HT du stock (anciens prix gardés dans _migr/stockPrixHt1) */
  let prixHtEnCours = null;
  function corrigerPrixHt() {
    return prixHtEnCours ||= (async () => {
      if (await store.get('_migr/stockPrixHt1')) return;
      const L = corrections(await articles(), (await cat.get()).produits), at = new Date().toISOString();
      await store.set('_migr/stockPrixHt1', { at, n: L.length, prix: L });
      for (const x of L) { const a = await store.get('stockArticles/' + x.id); if (a && a.prixHt === x.avant) await store.set('stockArticles/' + x.id, { ...a, prixHt: x.apres }); }
      if (L.length) log.info?.(`[stocks] prix d'achat TTC remis en HT : ${L.length}`);
    })().catch(e => { prixHtEnCours = null; log.error?.('[stocks] prix HT', e.message); });
  }
  async function contexte() {
    if (!(await store.get('_migr/stockCatalogue1'))) await repartirDuCatalogue(); /* avant de lire les bons et les réglages */
    await corrigerPrixHt();
    const [R, art, bons, dv, fa] = await Promise.all([reglages(), articles(), bonsListe(), store.list('devis'), store.list('factures')]);
    const facturees = new Set(fa.map(x => x.data).filter(f => f?.devisId && f.type !== 'avoir' && !f.annuleeParAvoir).map(f => f.devisId));
    const devis = dv.map(x => ({ ...x.data, id: x.data?.id || x.id }));
    const cmd = commandes({ devis, facturees, articles: art, bons, debut: R.debut, aujourdhui: aujourdhui() });
    for (const c of cmd) if (!c.tel && c.clientId) { const cl = await store.get('clients/' + c.clientId).catch(() => null); c.tel = cl?.tel || cl?.portable || ''; }
    return { R, art, bons, cmd };
  }
  /* enregistre un bon déjà vérifié : numéro, emplacements nouveaux, article « habituel » mis à jour */
  async function enregistrer(ctx, bon, R, art) {
    const T = TYPES[bon.type], an = bon.date.slice(0, 4);
    const k = 'stock/compteur-' + T.pre + '-' + an, c = ((await store.get(k))?.n || 0) + 1; await store.set(k, { n: c });
    const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const b = { ...bon, id, numero: `${T.pre}-${an}-${String(c).padStart(4, '0')}`, at: new Date().toISOString(), par: ctx?.name || ctx?.email || 'Automatique' };
    await store.set('stockBons/' + id, b);
    const neufs = await apresBon(b, b.lignes, R, art);
    if (ctx) audit(ctx, `stock : ${T.nom.toLowerCase()}`, 'stockBons/' + id, `${b.numero} · ${b.lignes.length} article(s)`);
    await alertesSeuil(b.lignes.map(l => l.articleId)).catch(e => log.error?.('[stocks] alerte', e.message));
    return { bon: b, nouveauxEmplacements: neufs };
  }
  /* autre page d'une facture déjà commencée (Jean-Luc 2026-12-09) : ses lignes s'ajoutent au MÊME bon, rien n'est compté deux fois */
  async function ajouterPage(ctx, id, bon, R, art) {
    const b0 = await store.get('stockBons/' + id); if (!b0 || b0.annule) return null;
    const lignes = bon.lignes.map(l => ({ ...l, ...(!l.page && bon.pages?.length === 1 ? { page: bon.pages[0] } : {}) }));
    const pages = pagesDe({ pages: [...pagesDe(b0), ...(bon.pages || [])] });
    const b = { ...b0, lignes: [...b0.lignes, ...lignes], ...(pages.length ? { pages } : {}), ...(!b0.numeroDoc && bon.numeroDoc ? { numeroDoc: bon.numeroDoc } : {}),
      ajouts: [...(b0.ajouts || []), { at: new Date().toISOString(), par: ctx?.name || ctx?.email || '', pages: bon.pages || [], n: lignes.length }] };
    await store.set('stockBons/' + id, b);
    const neufs = await apresBon(b, lignes, R, art);
    if (ctx) audit(ctx, 'stock : page ajoutée à une entrée', 'stockBons/' + id, `${b.numero} · ${bon.pages?.length ? 'page ' + bon.pages.join(', ') + ' · ' : ''}${lignes.length} article(s)`);
    await alertesSeuil(lignes.map(l => l.articleId)).catch(e => log.error?.('[stocks] alerte', e.message));
    return { bon: b, nouveauxEmplacements: neufs, ajoutees: lignes.length };
  }
  async function apresBon(b, lignes0, R, art) {
    const neufs = nouveauxEmplacements(lignes0.filter(l => !(b.type === 'inventaire' && !(l.qte > 0))), R.emplacements); /* un endroit vidé n'est pas recréé dans la liste */
    if (neufs.length) { const r = (await store.get('stock/reglages')) || {}; await store.set('stock/reglages', { ...r, emplacements: [...R.emplacements, ...neufs] }); }
    if (b.type === 'entree' || b.type === 'deplacement') for (const l of lignes0) {
      const a = art.find(x => x.id === l.articleId); if (!a) continue;
      const place = b.type === 'deplacement' ? l.vers : l.emplacement;
      const maj = { ...(place && place !== NON_RANGE ? { emplacement: place } : {}), ...(b.fournisseur && !a.fournisseur ? { fournisseur: b.fournisseur } : {}) };
      if (Object.keys(maj).length) await store.set('stockArticles/' + a.id, { ...(await store.get('stockArticles/' + a.id)), ...maj });
    }
    return neufs;
  }
  /* alerte SMS quand un article passe sous son seuil (Jean-Luc, 2026-12-06 : « attention, il manque des plateaux ») :
     une seule alerte tant qu'il reste sous le seuil ; elle se réarme quand on en rentre de nouveau */
  async function alertesSeuil(ids) {
    const x = await contexte(), L = etat({ articles: x.art, bons: x.bons, cmd: x.cmd }), deja = (await store.get('stock/alertes')) || {};
    let change = false;
    for (const l of L.filter(l => ids.includes(l.id) && l.seuil != null)) {
      const bas = l.enStock <= l.seuil;
      if (!bas && deja[l.id]) { delete deja[l.id]; change = true; continue; }
      if (!bas || deja[l.id]) continue;
      deja[l.id] = new Date().toISOString(); change = true;
      const texte = `Magnolia stock : attention, plus que ${qteTxt(l.enStock, l.unite)} ${l.nom}${Object.keys(l.parEmpl || {}).length ? ' (' + Object.keys(l.parEmpl).join(', ') + ')' : ''}. Seuil d'alerte : ${nb(l.seuil)}.`;
      const nums = String(x.R.smsAlerte || '').split(/[,;]+/).map(v => v.trim()).filter(Boolean);
      if (nums.length && brevo) for (const n of nums) await brevo.sendSms({ to: n, content: texte, lien: false });
      else await alerter(`Stock bas : ${l.nom}`, `<p>${esc(texte)}</p>`, texte);
      log.log?.('[stocks] alerte', texte);
    }
    if (change) await store.set('stock/alertes', deja);
  }
  /* le jour de l'événement, les commandes signées sortent toutes seules du stock */
  let enCours = false;
  async function sortiesAuto(x) {
    if (enCours) return false; enCours = true;
    try {
      let n = 0;
      for (const c of x.cmd.filter(c => c.aSortir && c.date <= aujourdhui() && c.besoins.length)) {
        const p = preparerBon(bonSortieCommande(c, 'auto'), { articles: x.art, bons: await bonsListe(), emplacements: x.R.emplacements, aujourdhui: aujourdhui() });
        if (p.bon) { await enregistrer(null, { ...p.bon, remarque: 'Sortie automatique le jour de l’événement' }, x.R, x.art); n++; }
      }
      return n > 0;
    } finally { enCours = false; }
  }
  const resume = b => ({ id: b.id, numero: b.numero, numeroDoc: b.numeroDoc || '', pages: b.pages || [], type: b.type, date: b.date, at: b.at, par: b.par, source: b.source, fournisseur: b.fournisseur, devisId: b.devisId, devisNumero: b.devisNumero, client: b.client, remarque: b.remarque, annule: b.annule || null, lignes: b.lignes.map(l => ({ articleId: l.articleId, nom: l.nom, qte: l.qte, unite: l.unite, emplacement: l.emplacement, vers: l.vers, casse: l.casse, avant: l.avant })) });

  /* lignes dans lesquelles on cherche la réponse à une question ; les plateaux repas ont leur propre compteur (fiche plateau, PR #849) */
  async function lignesQuestion(x) {
    const pr = (await plateauxRepas()).map(p => ({ id: 'plateau-' + p.slug, nom: p.nom, categorie: 'plateaux', unite: 'plateau', enStock: p.stock || 0, parEmpl: {}, reserve: 0, chezClients: 0 }));
    return [...etat({ articles: x.art, bons: x.bons, cmd: x.cmd }), ...pr.filter(p => p.enStock > 0)];
  }
  /* voix naturelle (Google) : server/voix.js (route /stocks/voix gardée là-bas) */
  const voixPro = () => !!String(process.env.GOOGLE_TTS_KEY || '').trim();
  /* réponse à une catégorie choisie après « quel est le stock global ? » : sans IA */
  A.post('/stocks/question', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, q = {};
    if (CAT_IDS.includes(b.categorie)) q.categorie = b.categorie;
    if (b.emplacement) q.emplacement = s(b.emplacement, 60);
    if (b.fournisseur) q.fournisseur = s(b.fournisseur, 60);
    const rep = repondre(q, await lignesQuestion(await contexte()));
    res.json({ reponse: rep.texte, trouves: rep.lignes, choix: rep.choix || null });
  }));
  /* « pas en stock chez nous » (loué ou commandé au fournisseur), pour plusieurs articles d'un coup ; hors: false = le remettre */
  A.post('/stocks/articles/hors-stock', sameSite, json, wrap(async (req, res) => {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(x => s(x, 160)).filter(Boolean))].slice(0, 2000), hors = req.body?.hors !== false;
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins un produit.' });
    let n = 0;
    for (const id of ids) { const a = await store.get('stockArticles/' + id); if (!a) continue; const neuf = { ...a }; if (hors) { neuf.horsStock = true; neuf.masque = true; } else { delete neuf.horsStock; delete neuf.masque; } await store.set('stockArticles/' + id, neuf); n++; }
    audit(req.ctx, hors ? 'stock : pas en stock chez nous' : 'stock : remis dans le stock', 'stockArticles', `${n} article(s)`);
    res.json({ ok: true, n });
  }));
  /* remettre dans le stock un produit retiré (« Pas chez nous ») ou effacé */
  A.post('/stocks/articles/remettre', sameSite, json, wrap(async (req, res) => {
    const id = s(req.body?.id, 160), a = await store.get('stockArticles/' + id);
    if (a) { const neuf = { ...a }; delete neuf.horsStock; delete neuf.masque; await store.set('stockArticles/' + id, neuf); }
    else {
      const c = await cat.get(), x = articlesDepuisCatalogue({ produits: c.produits, plateauxMetro: await plateauxMetro(), gourmanding: GOURM(), kits: await kits() }).find(y => y.id === id);
      const e = await effaces();
      if (!x && !e.ids[id]) return res.status(404).json({ error: 'Produit introuvable.' });
      await store.set('stockArticles/' + id, x ? { ...x, creeLe: new Date().toISOString() } : nettoyerArticle({ nom: e.ids[id], categorie: 'autre' }, id));
      delete e.ids[id]; await store.set('stock/effaces', e);
    }
    audit(req.ctx, 'stock : remis dans le stock', 'stockArticles/' + id, a?.nom || id); res.json({ ok: true });
  }));
  /* effacer plusieurs articles d'un coup (cases à cocher + confirmation dans le back-office) */
  A.post('/stocks/articles/effacer', sameSite, json, wrap(async (req, res) => {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(x => s(x, 160)).filter(Boolean))].slice(0, 2000);
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins un produit.' });
    let n = 0;
    for (const id of ids) { const a = await store.get('stockArticles/' + id); if (!a) continue; await store.delete('stockArticles/' + id); await noterEfface(id, a.nom); n++; audit(req.ctx, 'stock : article effacé', 'stockArticles/' + id, a.nom); }
    res.json({ ok: true, n });
  }));
  /* effacer un article (Jean-Luc, 2026-12-06 : essais à retirer) ; l'historique des bons est gardé */
  A.delete('/stocks/articles/:id', sameSite, wrap(async (req, res) => {
    const a = await store.get('stockArticles/' + req.params.id); if (!a) return res.status(404).json({ error: 'Article introuvable.' });
    await store.delete('stockArticles/' + req.params.id); await noterEfface(req.params.id, a.nom);
    audit(req.ctx, 'stock : article effacé', 'stockArticles/' + req.params.id, a.nom); res.json({ ok: true });
  }));
  /* classement salé / sucré par l'IA des produits alimentaires pas encore classés (en fond, au plus toutes les 10 min) */
  let goutEnCours = false, goutDernier = 0;
  async function classerGout() {
    if (!ia?.actif || goutEnCours || Date.now() - goutDernier < 6e5) return 0;
    goutEnCours = true; goutDernier = Date.now(); let n = 0;
    try {
      const L = (await articles()).filter(a => !a.horsStock && estAlim(a) && !(a.gout === 'sale' || a.gout === 'sucre') && !goutIaDe(a));
      for (let i = 0; i < L.length; i += 150) {
        const lot = L.slice(i, i + 150);
        let r; try { r = lireGout(IAjson(await ia.demander(promptGout(lot), { effort: 'low', maxTokens: 6000, usage: 'Stock : salé / sucré (automatique)', auto: true })), lot); } catch (e) { log.error?.('[stocks] salé/sucré', e.message); break; }
        for (const [id, g] of Object.entries(r)) { const a = await store.get('stockArticles/' + id); if (a && !a.gout) { await store.set('stockArticles/' + id, { ...a, goutIa: g, goutIaNom: a.nom }); n++; } }
      }
      if (n) log.info?.(`[stocks] salé / sucré classés par l'IA : ${n}`);
    } finally { goutEnCours = false; }
    return n;
  }
  /* photo de la boîte : l'IA lit l'emballage (« petits fours sucrés », « canapés salés »…) et propose le choix */
  A.post('/stocks/articles/:id/gout-photo', sameSite, require('express').json({ limit: '6mb' }), wrap(async (req, res) => {
    const a = await store.get('stockArticles/' + req.params.id); if (!a) return res.status(404).json({ error: 'Article introuvable.' });
    const img = String(req.body?.image || '').replace(/^data:image\/\w+;base64,/, '');
    if (!img || img.length > 4e6 || !/^[A-Za-z0-9+/=]+$/.test(img)) return res.status(400).json({ error: 'Photo illisible.' });
    if (!ia.actif) return res.status(503).json({ error: 'L’IA n’est pas branchée.' });
    let r; try { r = IAjson(await ia.demander(`Photo de l'emballage (ou du produit) « ${a.nom} » d'un traiteur. Ce produit est-il SALÉ ou SUCRÉ ? Lis ce qui est écrit sur la boîte s'il y a quelque chose (ex. « petits fours sucrés »), sinon regarde le produit. Réponds UNIQUEMENT avec {"gout":"sale" ou "sucre","lu":"les mots lus sur la boîte qui t'ont décidé, ou vide"}.`, { effort: 'low', maxTokens: 800, images: [img] })); }
    catch (e) { return res.status(502).json({ error: 'L’IA n’a pas pu lire la photo.' }); }
    const g = r?.gout === 'sale' || r?.gout === 'sucre' ? r.gout : '';
    if (g && !a.gout) await store.set('stockArticles/' + a.id, { ...a, goutIa: g, goutIaNom: a.nom, goutPhoto: true });
    res.json({ gout: g, lu: s(r?.lu, 120) });
  }));
  A.get('/stocks', wrap(async (req, res) => {
    classerGout().catch(e => log.error?.('[stocks] salé/sucré', e.message));
    if (await gourmandingCongel3()) { /* rangés une fois */ }
    await frigosPositifs();
    if (!(await store.get('_migr/stockUnites1'))) { /* une fois : unités en double harmonisées (« Plateaux » → « plateau ») */
      let n = 0; for (const a of await articles()) { const u = uniteNorm(a.unite); if (u !== a.unite) { await store.set('stockArticles/' + a.id, { ...a, unite: u }); n++; } }
      await store.set('_migr/stockUnites1', { at: new Date().toISOString(), n }); if (n) log.info?.(`[stocks] unités harmonisées : ${n}`);
    }
    let x = await contexte();
    if (await sortiesAuto(x)) x = await contexte();
    const lignes = etat({ articles: x.art, bons: x.bons, cmd: x.cmd });
    const valeur = voitValeur(req.ctx) ? valeurStock(lignes, CATEGORIES) : null;
    if (!valeur) for (const l of lignes) { delete l.valeurHt; delete l.prixFiche; }
    res.set('Cache-Control', 'no-store').json({ ...(valeur ? { valeur } : {}), unites: (() => { const n = {}; for (const a of x.art) if (!a.masque) { const u = uniteNorm(a.unite); n[u] = (n[u] || 0) + 1; } return [...new Set([...UNITES_STOCK, ...Object.keys(n).filter(u => n[u] >= 3).sort((a, b) => n[b] - n[a])])]; })(), /* la liste : les unités prévues + celles d'au moins 3 produits (la valeur d'un produit reste toujours affichée) */ aujourdhui: aujourdhui(), categories: CATEGORIES, types: TYPES, emplacements: x.R.emplacements, infosEmpl: await infosEmpl(), effaces: Object.entries((await effaces()).ids).map(([id, nom]) => ({ id, nom })), fournisseurs: x.R.fournisseurs.concat(x.art.flatMap(a => a.fournisseurs || [a.fournisseur]).filter((f, i, L) => f && L.indexOf(f) === i && !x.R.fournisseurs.some(y => cle(y) === cle(f)))), smsAlerte: x.R.smsAlerte, debut: x.R.debut, articles: x.art, etat: lignes, commandes: x.cmd, bons: x.bons.slice(-300).reverse().map(resume), iaActive: !!ia.actif, voixPro: voixPro(), photosAuto: ((await store.get('stock/photosAuto')) || {}).poses || [] });
  }));
  /* phrase dite → proposition à vérifier (rien n'est enregistré) ; une question reçoit sa réponse tout de suite */
  const essais = new Map();
  const jsonPhotos = require('express').json({ limit: '20mb' });
  A.post('/stocks/dictee', sameSite, jsonPhotos, wrap(async (req, res) => {
    const phrase = s(req.body?.texte, 1200);
    /* photos d'une facture ou d'un bon de livraison (JPEG réduits par le navigateur), 6 au plus */
    /* PDF de la facture (plusieurs pages) : gardé avec la marque « pdf: » pour que l'IA le lise comme un document */
    const images = (Array.isArray(req.body?.images) ? req.body.images : []).slice(0, 6).map(x => { x = String(x || ''); return /^data:application\/pdf;base64,/.test(x) ? 'pdf:' + x.replace(/^data:[^,]*,/, '') : x.replace(/^data:image\/\w+;base64,/, ''); })
      .filter(x => { const d = x.replace(/^pdf:/, ''); return d && d.length < (x.startsWith('pdf:') ? 11e6 : 3e6) && /^[A-Za-z0-9+/=]+$/.test(d); });
    if (phrase.length < 3 && !images.length) return res.status(400).json({ error: 'Dites d’abord ce qui entre ou sort du stock, ou prenez la facture en photo.' });
    if (!ia.actif) return res.status(503).json({ error: 'L’IA n’est pas branchée : remplissez la fiche à la main.' });
    const h = Math.floor(Date.now() / 36e5), e = essais.get(req.ctx.uid), n = e?.h === h ? e.n + 1 : 1; essais.set(req.ctx.uid, { h, n });
    if (n > 120) return res.status(429).json({ error: 'Beaucoup de phrases cette heure-ci : remplissez la fiche à la main.' });
    const x = await contexte(), actifs = x.art.filter(a => !a.masque), proches = images.length ? actifs.filter(a => a.categorie !== 'materiel' || !a.produits.length) : articlesProches(phrase, actifs);
    let r;
    try { r = IAjson(await ia.demander(promptDictee({ phrase, articles: proches, emplacements: x.R.emplacements, fournisseurs: x.R.fournisseurs, aujourdhui: aujourdhui(), commandes: x.cmd, photos: images.length }), { effort: images.length ? 'medium' : 'low', maxTokens: images.length ? 12000 : 1500, images })); }
    catch (err) { log.error?.('[stocks] dictée', err.message); return res.status(502).json({ error: 'L’IA n’a pas compris : redites la phrase ou remplissez la fiche à la main.' }); }
    const prop = lireDictee(r, { articles: x.art, emplacements: x.R.emplacements, fournisseurs: x.R.fournisseurs, aujourdhui: aujourdhui(), commandes: x.cmd });
    if (prop.type === 'question') {
      const rep = repondre(prop.question, await lignesQuestion(x)); return res.json({ ...prop, reponse: rep.texte, trouves: rep.lignes, choix: rep.choix || null });
    }
    res.json({ ...prop, doublon: doublonBon(prop, x.bons), suite: suiteBon(prop, x.bons), nouveauxEmplacements: nouveauxEmplacements(prop.lignes, x.R.emplacements) });
  }));
  /* validation : les articles nouveaux sont créés, puis le bon est enregistré */
  A.post('/stocks/bons', sameSite, json, wrap(async (req, res) => {
    const x = await contexte(), b = { ...(req.body || {}) }, crees = [];
    /* déjà enregistré ? on prévient avant de créer quoi que ce soit ; « forcer » = enregistrer quand même */
    const dbl = !req.body?.forcer && doublonBon({ ...req.body, fournisseur: s(req.body?.fournisseur, 60), date: dateOk(req.body?.date) ? req.body.date : aujourdhui() }, x.bons);
    if (dbl) return res.status(409).json({ error: `Ce document semble déjà enregistré : bon ${dbl.numero} du ${dbl.date.split('-').reverse().join('/')} (${dbl.raison}).`, doublon: dbl });
    b.lignes = [];
    for (const l of Array.isArray(req.body?.lignes) ? req.body.lignes.slice(0, 200) : []) {
      if (!l?.articleId && l?.nouveau?.nom) {
        const a0 = nettoyerArticle({ ...l.nouveau, fournisseur: req.body.fournisseur || '', emplacement: l.emplacement || '', prixHt: l.prixHt }); /* prix lu sur la facture */
        let a = x.art.find(y => cle(y.nom) === cle(a0.nom));
        if (!a) { let id = a0.id, i = 2; while (x.art.some(y => y.id === id)) id = a0.id + '-' + i++; a = { ...a0, id, creeLe: new Date().toISOString(), par: req.ctx.name || '' }; await store.set('stockArticles/' + id, a); x.art.push(a); crees.push(a.nom); }
        b.lignes.push({ ...l, articleId: a.id });
      } else b.lignes.push(l);
    }
    if (b.devisId) { const c = x.cmd.find(y => y.devisId === b.devisId); if (c) Object.assign(b, { devisNumero: c.numero, client: c.client, adresse: c.adresse || '', tel: c.tel || '' }); }
    /* sortie demandée à Barbara : destination obligatoire (Jean-Luc 2026-12-11 : « où est passé le produit ») */
    if (b.source === 'barbara' && ['sortie', 'perte'].includes(b.type) && !s(b.destination, 120).trim() && !s(b.devisNumero, 40).trim()) return res.status(400).json({ error: 'Dites pour qui (ou pour quoi) le produit sort, ou pour quel devis.' });
    const p = preparerBon(b, { articles: x.art, bons: x.bons, emplacements: x.R.emplacements, aujourdhui: aujourdhui() });
    if (p.erreur) return res.status(400).json({ error: p.erreur });
    /* autre page d'une facture déjà commencée : ajoutée au même bon (sauf « enregistrer à part ») */
    const suite = !req.body?.forcer && !req.body?.aPart && suiteBon(p.bon, x.bons);
    if (suite) { const r = await ajouterPage(req.ctx, suite.id, p.bon, x.R, x.art); if (r) return res.json({ ok: true, bon: resume(r.bon), ajouteA: { id: suite.id, numero: suite.numero, pages: r.bon.pages || [], ajoutees: r.ajoutees }, articlesCrees: crees, nouveauxEmplacements: r.nouveauxEmplacements }); }
    const r = await enregistrer(req.ctx, p.bon, x.R, x.art);
    /* sortie demandée à Barbara : le responsable est prévenu si c'est quelqu'un d'autre (Jean-Luc 2026-12-11) */
    if (p.bon.source === 'barbara' && ['sortie', 'perte'].includes(p.bon.type)) await apresSortieBarbara(req.ctx, r.bon).catch(e => log.error?.('[stock] SMS sortie Barbara', e.message));
    res.json({ ok: true, bon: resume(r.bon), articlesCrees: crees, nouveauxEmplacements: r.nouveauxEmplacements });
  }));
  /* un bon ne se modifie pas : on l'annule (il ne compte plus), avec qui et quand */
  A.post('/stocks/bons/:id/annuler', sameSite, json, wrap(async (req, res) => {
    const b = await store.get('stockBons/' + req.params.id); if (!b) return res.status(404).json({ error: 'Bon introuvable.' });
    await store.set('stockBons/' + b.id, { ...b, annule: { at: new Date().toISOString(), par: req.ctx.name || '' } });
    audit(req.ctx, 'stock : bon annulé', 'stockBons/' + b.id, b.numero); res.json({ ok: true });
  }));
  /* sortir une commande maintenant (avant le jour J) */
  A.post('/stocks/commandes/:devisId/sortie', sameSite, json, wrap(async (req, res) => {
    const x = await contexte(), c = x.cmd.find(y => y.devisId === req.params.devisId && y.aSortir);
    if (!c) return res.status(404).json({ error: 'Commande déjà sortie ou introuvable.' });
    const p = preparerBon(bonSortieCommande(c), { articles: x.art, bons: x.bons, emplacements: x.R.emplacements, aujourdhui: aujourdhui() });
    if (p.erreur) return res.status(400).json({ error: p.erreur });
    const r = await enregistrer(req.ctx, p.bon, x.R, x.art); res.json({ ok: true, bon: resume(r.bon) });
  }));
  const R0 = async () => (await cat.get()).reglages || {};
  A.get('/stocks/bons/:id/document', wrap(async (req, res) => {
    const b = await store.get('stockBons/' + req.params.id); if (!b) return res.status(404).send('Bon introuvable.');
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(documentBon(b, { R: await R0(), retour: '/admin#/stocks/mouvements' }));
  }));
  /* Tableau du stock (Jean-Luc 2026-12-07) : les lignes affichées, en Excel */
  A.post('/stocks/tableau/xlsx', sameSite, json, wrap(async (req, res) => {
    const x = await contexte(), L = etat({ articles: x.art, bons: x.bons, cmd: x.cmd }), art = new Map(x.art.map(a => [a.id, a]));
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 5000) : [], pos = new Map(ids.map((id, i) => [id, i]));
    const P = (ids.length ? L.filter(l => pos.has(l.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id)) : L).filter(l => art.has(l.id));
    const lignes = [['Produit', 'Catégorie', 'Quantité', 'Unité', 'Endroit(s)', 'Endroit habituel', 'Fournisseur', 'Prix d’achat HT', 'Salé / sucré', 'Photo', 'Manque']];
    for (const l of P) {
      const a = art.get(l.id), E = Object.entries(l.parEmpl || {}).filter(([, n]) => n > 0), px = a.prixHt || l.prixHt || '';
      const manque = [!l.vu && 'quantité', !a.emplacement && !E.length && 'endroit', !a.fournisseur && 'fournisseur', !px && 'prix', !a.photo && 'photo'].filter(Boolean).join(', ');
      lignes.push([a.nom, catNom(a.categorie), l.vu ? l.enStock : '', a.unite, E.map(([e, n]) => `${e} : ${nb(n)}`).join(' · '), a.emplacement || '', [a.fournisseur, ...(a.fournisseurs || []).slice(1)].filter(Boolean).join(', '), px, l.gout === 'sucre' ? 'sucré' : l.gout === 'sale' ? 'salé' : '', a.photo ? 'oui' : 'non', manque]);
    }
    res.set('Cache-Control', 'no-store').set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="stock-${aujourdhui()}.xlsx"`)
      .send(ecrireXlsx([{ nom: 'Stock', largeurs: [40, 24, 10, 12, 30, 18, 22, 14, 12, 8, 30], lignes }]));
  }));
  /* Barbara : « quel est le montant total du stock ? », en tout et par catégorie (Jean-Luc, 2027-01-01) */
  A.get('/stocks/valeur', wrap(async (req, res) => {
    if (!voitValeur(req.ctx)) return res.status(403).json({ error: 'La valeur du stock est réservée au propriétaire.' });
    const x = await contexte();
    res.set('Cache-Control', 'no-store').json(valeurStock(etat({ articles: x.art, bons: x.bons, cmd: x.cmd }), CATEGORIES));
  }));
  A.get('/stocks/inventaire', wrap(async (req, res) => {
    const x = await contexte(), L = etat({ articles: x.art, bons: x.bons, cmd: x.cmd }), type = ['entreprise', 'marchandises'].includes(req.query?.type) ? req.query.type : 'tout';
    if (req.query?.format === 'xlsx') return res.set('Cache-Control', 'no-store').set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="inventaire-${type}-${aujourdhui()}.xlsx"`).send(xlsxInventaire(L, { type, aujourdhui: aujourdhui(), valeurs: voitValeur(req.ctx) }));
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(documentInventaire(L, { type, valeurs: voitValeur(req.ctx), R: await R0(), retour: '/admin#/stocks/voir', aujourdhui: aujourdhui(), xlsx: `/api/admin/stocks/inventaire?type=${type}&format=xlsx` }));
  }));
  A.get('/stocks/etat/document', wrap(async (req, res) => {
    const x = await contexte(), q = req.query || {};
    let L = etat({ articles: x.art, bons: x.bons, cmd: x.cmd });
    const f = [];
    if (q.cat && CAT_IDS.includes(q.cat)) { L = L.filter(l => l.categorie === q.cat); f.push(catNom(q.cat)); }
    if (q.four) { L = L.filter(l => (l.fournisseur || 'Sans fournisseur') === q.four); f.push(String(q.four)); }
    if (q.empl) { L = L.filter(l => (l.parEmpl || {})[q.empl] > 0).map(l => ({ ...l, parEmpl: { [q.empl]: l.parEmpl[q.empl] } })); f.push(String(q.empl)); }
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(documentEtat(L, { par: ['categorie', 'emplacement', 'fournisseur'].includes(q.par) ? q.par : 'categorie', filtre: f.join(' · '), R: await R0(), retour: '/admin#/stocks/etat', aujourdhui: aujourdhui() }));
  }));
  A.post('/stocks/articles', sameSite, json, wrap(async (req, res) => {
    const art = await articles(), a0 = nettoyerArticle(req.body || {});
    if (art.some(y => cle(y.nom) === cle(a0.nom) && (y.categorie === 'entreprise') === (a0.categorie === 'entreprise'))) return res.status(400).json({ error: 'Un article porte déjà ce nom.' });
    let id = a0.id, i = 2; while (art.some(y => y.id === id)) id = a0.id + '-' + i++;
    await store.set('stockArticles/' + id, { ...a0, id, creeLe: new Date().toISOString(), par: req.ctx.name || '' });
    audit(req.ctx, 'stock : article créé', 'stockArticles/' + id, a0.nom); res.json({ ok: true, id });
  }));
  /* empreintes des photos de produits (photos en double, calculées par le back-office) : { adresse de la photo: empreinte } */
  A.get('/stocks/empreintes', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(((await store.get('stock/empreintes')) || {}).e || {})));
  A.post('/stocks/empreintes', sameSite, json, wrap(async (req, res) => {
    const d = (await store.get('stock/empreintes')) || {}, e = d.e || {};
    let n = 0; for (const [u, h] of Object.entries(req.body?.empreintes || {}).slice(0, 2000)) if (photoOk(u) && /^[0-9a-f]{16}([0-9a-f]{96})?$/.test(String(h))) { e[s(u, 400)] = h; n++; }
    const cles = Object.keys(e); if (cles.length > 20000) for (const k of cles.slice(0, cles.length - 20000)) delete e[k];
    if (n) await store.set('stock/empreintes', { e, majLe: new Date().toISOString() });
    res.json({ ok: true, n });
  }));
  A.put('/stocks/articles/:id', sameSite, json, wrap(async (req, res) => {
    const avant = await store.get('stockArticles/' + req.params.id); if (!avant) return res.status(404).json({ error: 'Article introuvable.' });
    const b = { ...avant, ...req.body }, rb = req.body || {};
    if (!Array.isArray(rb.fournisseurs) && 'fournisseur' in rb) b.fournisseurs = [rb.fournisseur, ...(avant.fournisseurs || []).slice(1)]; /* une seule case (À compléter…) : change l'habituel, garde les autres */
    if (Array.isArray(rb.fournisseurs)) b.fournisseur = rb.fournisseurs[0] || '';
    if (!Array.isArray(rb.photosPlace) && 'photoPlace' in rb) { const L = [...(avant.photosPlace || (avant.photoPlace ? [avant.photoPlace] : []))]; if (rb.photoPlace) L[0] = rb.photoPlace; else L.shift(); b.photosPlace = L; } /* ancienne façon : change la 1re photo */
    const a = nettoyerArticle(b, avant.id);
    const neuf = { ...avant, ...a, majLe: new Date().toISOString(), majPar: req.ctx.name || '' }; if (!a.photo) delete neuf.photo; if (!a.photoPlace) { delete neuf.photoPlace; delete neuf.photosPlace; } if (!a.autresCats) delete neuf.autresCats; if (!a.gout) delete neuf.gout; if (!a.fournisseurs) delete neuf.fournisseurs; if (!a.prixHt) delete neuf.prixHt; if (!a.dateAchat) delete neuf.dateAchat; if (INTERNES.includes(a.categorie)) { neuf.produits = []; neuf.location = false; } if (!a.remarque) delete neuf.remarque; if (!a.horsStock) delete neuf.horsStock; if (!a.masque) delete neuf.masque; /* photo de l'endroit, en plan large */
    if (a.prixHt > 0 && (rb.prixConfirme === true || a.prixHt !== avant.prixHt)) neuf.prixMajLe = neuf.majLe; /* prix tapé ou confirmé : passe devant les entrées d'avant */
    await store.set('stockArticles/' + a.id, neuf);
    audit(req.ctx, 'stock : article modifié', 'stockArticles/' + a.id, a.nom); res.json({ ok: true, article: a });
  }));
  /* ---------- Gestion des emplacements (Jean-Luc, 2026-12-06) : créer, renommer, préciser, effacer ----------
     Renommer ou effacer un endroit qui contient du stock = un bon de déplacement (l'historique reste juste). */
  async function deplacerTout(req, x, de, vers, motif) {
    const S = calculer(x.bons), lignes = Object.entries(S).filter(([, v]) => (v.parEmpl[de] || 0) > 0).map(([articleId, v]) => ({ articleId, qte: v.parEmpl[de], emplacement: de, vers }));
    if (lignes.length) {
      const p = preparerBon({ type: 'deplacement', source: 'ecran', remarque: motif, lignes }, { articles: x.art, bons: x.bons, emplacements: x.R.emplacements, aujourdhui: aujourdhui() });
      if (p.erreur) throw Object.assign(new Error(p.erreur), { status: 400 });
      await enregistrer(req.ctx, p.bon, x.R, x.art);
    }
    for (const a of x.art) if (a.emplacement === de) await store.set('stockArticles/' + a.id, { ...(await store.get('stockArticles/' + a.id)), emplacement: vers || '' });
    return lignes.length;
  }
  /* Ranger plusieurs produits au même endroit (Jean-Luc, 2026-12-06 : « tous les Gourmanding dans le congel 3 ») :
     ce qui est rangé ailleurs part par un bon de déplacement (l'historique reste juste), et l'endroit habituel devient le nouveau. */
  /* de : seulement ce qui est à cet endroit (« retire-le du 15 et mets-le dans le 12 ») ; qte : seulement cette quantité (Barbara, 2026-12-11) */
  async function rangerArticles(ctx, x, ids, vers, motif, { de = '', qte = 0 } = {}) {
    const S = calculer(x.bons), set = [...new Set(ids)].filter(id => x.art.some(a => a.id === id)), lignes = [];
    let partiel = false;
    for (const id of set) for (const [e, q] of Object.entries(S[id]?.parEmpl || {})) {
      if (!(q > 0) || e === vers || (de && cleEmpl(e) !== cleEmpl(de))) { if (de && q > 0 && e !== vers) partiel = true; continue; }
      const n = qte > 0 ? Math.min(q, qte) : q; if (n < q) partiel = true;
      lignes.push({ articleId: id, qte: n, emplacement: e, vers });
    }
    for (let i = 0; i < lignes.length; i += 200) {
      const ctxB = i ? await contexte() : x;
      const p = preparerBon({ type: 'deplacement', source: 'ecran', remarque: motif, lignes: lignes.slice(i, i + 200) }, { articles: ctxB.art, bons: ctxB.bons, emplacements: ctxB.R.emplacements, aujourdhui: aujourdhui() });
      if (p.erreur) throw Object.assign(new Error(p.erreur), { status: 400 });
      await enregistrer(ctx, p.bon, ctxB.R, ctxB.art);
    }
    if (!lignes.length && !x.R.emplacements.includes(vers)) { const r = (await store.get('stock/reglages')) || {}; await store.set('stock/reglages', { ...r, emplacements: [...x.R.emplacements, vers] }); }
    if (!partiel) for (const id of set) { const a = await store.get('stockArticles/' + id); if (a && a.emplacement !== vers) await store.set('stockArticles/' + id, { ...a, emplacement: vers }); } /* endroit habituel : seulement si tout y est */
    return { n: set.length, deplaces: lignes.length, qte: lignes.reduce((t, l) => t + l.qte, 0) };
  }
  A.post('/stocks/articles/ranger', sameSite, json, wrap(async (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(v => s(v, 160)).filter(Boolean).slice(0, 2000);
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins un produit.' });
    const x = await contexte(), vers = nomEmplacement(req.body?.vers, x.R.emplacements);
    if (!vers) return res.status(400).json({ error: 'Choisissez l’endroit.' });
    const de = req.body?.de ? nomEmplacement(req.body.de, x.R.emplacements) : '', qte = Math.max(0, Number(req.body?.qte) || 0);
    if (de && !ids.some(id => (calculer(x.bons)[id]?.parEmpl || {})[de] > 0)) return res.status(400).json({ error: `Il n’y a rien de ce produit à ${de}.` });
    const r = await rangerArticles(req.ctx, x, ids, vers, req.body?.motif ? s(req.body.motif, 200) : de ? `Déplacé de ${de} à ${vers}` : `Tout rangé à ${vers}`, { de, qte });
    audit(req.ctx, 'stock : produits rangés au même endroit', 'stockArticles', `${r.n} produit(s) → ${vers}`);
    res.json({ ok: true, vers, ...r });
  }));
  /* une fois : tous les produits Gourmanding au Congel 3 (Jean-Luc, 2026-12-06) */
  async function gourmandingCongel3() {
    if (await store.get('_migr/stockGourmCongel3')) return false;
    const x = await contexte(), vers = nomEmplacement('Congel 3', x.R.emplacements), ids = x.art.filter(estGourmanding).map(a => a.id);
    const r = ids.length ? await rangerArticles(null, x, ids, vers, 'Tous les produits Gourmanding au Congel 3 (demande de Jean-Luc)') : { n: 0, deplaces: 0 };
    await store.set('_migr/stockGourmCongel3', { at: new Date().toISOString(), vers, ...r });
    if (r.n) log.info?.(`[stocks] ${r.n} produits Gourmanding rangés au ${vers} (${r.deplaces} déplacement(s))`);
    return r.n > 0;
  }
  /* une fois : Frigo positif 1, 2, 3 → 11, 12, 13 (stock déplacé par bon de déplacement), puis 14 à 17 ajoutés, à la même place dans la liste */
  async function frigosPositifs() {
    if (await store.get('_migr/stockFrigosPositifs')) return false;
    const x = await contexte(), anciens = ['Frigo positif 1', 'Frigo positif 2', 'Frigo positif 3'];
    let deplaces = 0;
    /* noms écrits autrement (« Frigo Positif 2 ») compris aussi */
    const S0 = calculer(x.bons), vus = [...new Set([...x.R.emplacements, ...Object.values(S0).flatMap(v => Object.keys(v.parEmpl || {})), ...x.art.map(a => a.emplacement)].filter(Boolean))];
    const ancienDe = e => anciens.findIndex(a => cleEmpl(a) === cleEmpl(e));
    for (const de of vus) { const i = ancienDe(de); if (i >= 0) deplaces += await deplacerTout({ ctx: null }, await contexte(), de, FRIGOS_POSITIFS[i], `${de} devient ${FRIGOS_POSITIFS[i]} (demande de Jean-Luc)`); }
    const r = (await store.get('stock/reglages')) || {}, L0 = (r.emplacements || x.R.emplacements).filter(e => !FRIGOS_POSITIFS.includes(e));
    const i0 = L0.findIndex(e => ancienDe(e) >= 0), L = L0.filter(e => ancienDe(e) < 0);
    L.splice(i0 >= 0 ? i0 : L.findIndex(e => !/^Congel \d+$/.test(e)) >= 0 ? L.findIndex(e => !/^Congel \d+$/.test(e)) : L.length, 0, ...FRIGOS_POSITIFS);
    const infos = { ...(r.infosEmpl || {}) }; for (const de of Object.keys(infos)) { const i = ancienDe(de); if (i >= 0) { infos[FRIGOS_POSITIFS[i]] ||= infos[de]; delete infos[de]; } }
    await store.set('stock/reglages', { ...((await store.get('stock/reglages')) || r), emplacements: L, ...(r.infosEmpl ? { infosEmpl: infos } : {}) });
    await store.set('_migr/stockFrigosPositifs', { at: new Date().toISOString(), deplaces });
    return true;
  }
  const infosEmpl = async () => ((await store.get('stock/reglages')) || {}).infosEmpl || {};
  A.post('/stocks/emplacements', sameSite, json, wrap(async (req, res) => {
    const x = await contexte(), nom = nomEmplacement(req.body?.nom, x.R.emplacements);
    if (!nom) return res.status(400).json({ error: 'Tapez le nom de l’endroit.' });
    if (x.R.emplacements.includes(nom)) return res.status(409).json({ error: `« ${nom} » existe déjà.` });
    const r = (await store.get('stock/reglages')) || {}, info = s(req.body?.info, 200);
    await store.set('stock/reglages', { ...r, emplacements: [...x.R.emplacements, nom], infosEmpl: { ...(r.infosEmpl || {}), ...(info ? { [nom]: info } : {}) } });
    audit(req.ctx, 'stock : nouvel emplacement', 'stock/reglages', nom); res.json({ ok: true, nom });
  }));
  A.post('/stocks/emplacements/modifier', sameSite, json, wrap(async (req, res) => {
    const x = await contexte(), ancien = s(req.body?.ancien, 60);
    if (!x.R.emplacements.includes(ancien)) return res.status(404).json({ error: 'Emplacement introuvable.' });
    const autres = x.R.emplacements.filter(e => e !== ancien), nom = nomEmplacement(req.body?.nom || ancien, autres);
    if (!nom) return res.status(400).json({ error: 'Tapez le nom de l’endroit.' });
    const fusion = nom !== ancien && autres.includes(nom);
    let n = 0;
    if (nom !== ancien) {
      n = await deplacerTout(req, x, ancien, nom, `Emplacement renommé : ${ancien} → ${nom}`);
    }
    const r = (await store.get('stock/reglages')) || {}, I = { ...(r.infosEmpl || {}) }, info = s(req.body?.info, 200);
    if (nom !== ancien) delete I[ancien];
    if (info) I[nom] = info; else if (!fusion) delete I[nom];
    const liste = fusion ? autres : x.R.emplacements.map(e => e === ancien ? nom : e);
    await store.set('stock/reglages', { ...r, emplacements: liste, infosEmpl: I });
    audit(req.ctx, 'stock : emplacement modifié', 'stock/reglages', `${ancien} → ${nom}`); res.json({ ok: true, nom, deplaces: n, fusion });
  }));
  A.post('/stocks/emplacements/effacer', sameSite, json, wrap(async (req, res) => {
    const x = await contexte(), nom = s(req.body?.nom, 60), vers = s(req.body?.vers, 60);
    if (!x.R.emplacements.includes(nom)) return res.status(404).json({ error: 'Emplacement introuvable.' });
    const S = calculer(x.bons), plein = Object.values(S).filter(v => (v.parEmpl[nom] || 0) > 0).length;
    if (plein && (!vers || vers === nom || !x.R.emplacements.includes(vers))) return res.status(409).json({ error: `${plein} produit${plein > 1 ? 's sont' : ' est'} encore rangé${plein > 1 ? 's' : ''} à « ${nom} » : choisissez où ${plein > 1 ? 'les' : 'le'} mettre.`, plein });
    const n = await deplacerTout(req, x, nom, plein ? vers : '', `Emplacement effacé : ${nom}${plein ? ' → ' + vers : ''}`);
    const r = (await store.get('stock/reglages')) || {}, I = { ...(r.infosEmpl || {}) }; delete I[nom];
    await store.set('stock/reglages', { ...r, emplacements: ((await reglages()).emplacements).filter(e => e !== nom), infosEmpl: I });
    audit(req.ctx, 'stock : emplacement effacé', 'stock/reglages', nom + (vers ? ' → ' + vers : '')); res.json({ ok: true, deplaces: n });
  }));
  A.put('/stocks/reglages', sameSite, json, wrap(async (req, res) => {
    const liste = v => [...new Set((Array.isArray(v) ? v : String(v || '').split('\n')).map(x => s(x, 60)).filter(Boolean))].slice(0, 400);
    const r = (await store.get('stock/reglages')) || {}, E = liste(req.body?.emplacements), F = liste(req.body?.fournisseurs);
    await store.set('stock/reglages', { ...r, ...(E.length ? { emplacements: E } : {}), ...(F.length ? { fournisseurs: F } : {}), ...(req.body?.smsAlerte !== undefined ? { smsAlerte: s(req.body.smsAlerte, 300) } : {}) });
    audit(req.ctx, 'stock : emplacements et fournisseurs', 'stock/reglages', `${E.length} emplacements, ${F.length} fournisseurs`); res.json({ ok: true });
  }));
}

module.exports = { uniteNorm, UNITES_STOCK, promptGout, lireGout, goutDe, goutQuestion, repondre, commandeExterieure, FRIGOS_POSITIFS, estGourmanding, cleEmpl, routes, photosAuto, produitGourmanding, motsSig, doublonBon, plateauAssortiment, estPlateauAssortiment, photosFournisseur, photoGourmanding, photosPlateauxMetro, photoMetro, suiteBon, pageNorm, CATEGORIES, CAT_IDS, catNom, EMPLACEMENTS, FOURNISSEURS, NON_RANGE, TYPES, nettoyerArticle, articlesDepuisCatalogue, categorieBoisson, calculer, besoinsDevis, commandeFerme, commandes, etat, grouper, preparerBon, bonSortieCommande, bonRetourCommande, articlesProches, promptDictee, nomEmplacement, nouveauxEmplacements, aOuDans, lireDictee, repondre, documentBon, documentEtat, qteTxt, idDe, dateOk };
