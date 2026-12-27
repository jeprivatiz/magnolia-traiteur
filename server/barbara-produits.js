'use strict';
/* Barbara ajoute des produits au catalogue (Jean-Luc, 2026-12-25 : « que Barbara soit capable de rajouter des produits dans le catalogue
   quand on lui demandera »). Ici : vérifier ce qu'on lui a donné, trouver la rubrique, éviter les doublons et préparer les fiches de la carte.
   Rien n'est créé ici : c'est le « oui » de la personne qui enregistre (POST /api/admin/produits, avec ses droits).
   Règles : jamais de prix inventé ; fiche MASQUÉE sauf demande expresse avec prix ET photo ; minimum 5 à la pièce / portion, 10 par personne (5 pour les spécialités du monde). */
const { RANGEMENTS, rangementDe } = require('./seed');
const { ORDRE: ALLERGENES } = require('./allergenes');

const UNITES = ['personne', 'pièce', 'portion', 'plateau', 'coffret', 'corbeille', 'gâteau', 'forfait', 'prestation', 'heure', 'location', 'bouteille', 'cocktail', 'lot de 6', 'conditionnement', 'litre', 'table', 'chaise', 'km', 'unité'];
const MAX = 15;
const ALCOOL = new Set(['champagne', 'bieres', 'vins-rouges', 'vins-blancs', 'vins-roses', 'alcools-forts']); /* TVA 20 % d'office */
const str = (v, n = 300) => (v == null ? '' : String(v).trim().slice(0, n));
const net = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const cle = s => net(String(s || '').replace(/\*\*/g, '')).split(' ').map(m => m.replace(/[sx]$/, '')).join(' ');
const MONDE5 = require('./monde-min5');
const cents = v => (v != null && v !== '' && Number.isFinite(+v) && +v > 0 ? Math.round(+v * 100) : null);
const euros = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

const PRODUIT = {
  nom: { type: 'string', description: 'nom affiché sur le site' },
  rubrique: { type: 'string', description: 'nom de la rubrique OU de la spécialité du catalogue (« Buffet antillais », « La cave de Magnolia », « Les indispensables »…)' },
  section: { type: 'string', description: 'section de la page : buffets, entrées, plats, accompagnements, desserts, divers, animations, location, vins rouges… (facultatif, sinon automatique)' },
  prixTTC: { type: 'number', description: 'prix de vente TTC en euros pour UNE unité, seulement s’il est dit' },
  prixVenteHT: { type: 'number', description: 'à la place de prixTTC si le prix de vente est donné hors taxes (l’outil ajoute la TVA)' },
  prixAchatHT: { type: 'number', description: 'prix d’achat hors taxes pour une unité, seulement s’il est dit' },
  fournisseur: { type: 'string', description: 'interne, jamais montré au client' },
  unite: { type: 'string', enum: UNITES, description: 'le prix est par…' },
  min: { type: 'number', description: 'minimum de commande, seulement s’il est dit' },
  tva: { type: 'number', enum: [5.5, 10, 20], description: 'seulement si dite ; sinon celle de la rubrique, et 20 pour une boisson alcoolisée' },
  contenu: { type: 'string', description: 'ce que contient une unité (« 4 brochettes », « 70 cl »), si c’est dit' },
  accroche: { type: 'string', description: 'une phrase de présentation, écrite SEULEMENT avec ce qu’on t’a dit' },
  composition: { type: 'array', description: 'pour un menu, un buffet ou un coffret : ce qu’il contient, par partie', items: { type: 'object', properties: { titre: { type: 'string' }, elements: { type: 'array', items: { type: 'string' } } }, required: ['titre', 'elements'] } },
  allergenes: { type: 'array', items: { type: 'string', enum: ALLERGENES }, description: 'seulement ceux qui sont dits ou écrits dans le document' },
  regime: { type: 'string', enum: ['vegetarien', 'vegan'], description: 'seulement si c’est dit' },
  photos: { type: 'array', items: { type: 'number' }, description: 'numéros des images jointes (« image n° 1 »…) qui sont la photo de CE produit' },
  photosTrouvees: { type: 'array', items: { type: 'string' }, description: 'ref données par chercher_photos pour CE produit, la photo de présentation en premier, puis la galerie (3 ou 4 en tout)' },
  photosEcart: { type: 'string', description: 'À REMPLIR si une photo choisie ne montre pas exactement le plat : ce qu’elle montre et ce qui diffère, en une phrase courte (« Macaronis au fromage, sans jambon »). Affiché sur la carte.' },
  statut: { type: 'string', enum: ['masque', 'visible'], description: 'visible SEULEMENT si la personne demande de le mettre en ligne ; sinon masque' },
  memeNomAccepte: { type: 'boolean', description: 'true seulement si la personne veut une autre fiche alors que ce nom existe déjà' },
};
const OUTIL = {
  name: 'proposer_nouveau_produit',
  description: `AJOUTE un ou plusieurs NOUVEAUX produits au catalogue (jusqu’à ${MAX} par carte ; au-delà, fais plusieurs fois). Une carte s’affiche avec chaque fiche ; rien n’est créé sans le oui. Appelle-le TOUT DE SUITE avec ce que tu sais, même presque rien : il dit ce qui manque. N’INVENTE jamais un prix, un ingrédient, un allergène ou un fournisseur. Pour changer un produit qui existe déjà : proposer_modif_produit.`,
  input_schema: { type: 'object', properties: { produits: { type: 'array', items: { type: 'object', properties: PRODUIT } }, sansPrixAccepte: { type: 'boolean', description: 'true SEULEMENT si la personne a dit de créer la fiche sans prix' } }, required: ['produits'] },
};

/* « Buffet antillais » → la spécialité et sa rubrique ; « cave » → La cave de Magnolia ; plusieurs possibles → on demande */
function trouverRubrique(rubs, dit) {
  const q = cle(dit); if (!q) return { choix: [] };
  const tous = [];
  for (const r of rubs) {
    if (r.slug === 'lieux') continue;
    tous.push({ r, noms: [cle(r.nom), cle(r.slug)] });
    for (const s of r.sous || []) tous.push({ r, s, noms: [cle(s.nom), cle(s.slug)] });
  }
  const mots = q.split(' ').filter(m => m.length > 2);
  for (const test of [x => x.noms.includes(q), x => x.noms.some(n => (' ' + n + ' ').includes(' ' + q + ' ')), x => mots.length > 0 && x.noms.some(n => mots.every(m => (' ' + n).includes(' ' + m)))]) {
    const L = tous.filter(test); if (L.length) return { choix: L };
  }
  return { choix: [] };
}
const nomRub = x => x.r.nom + (x.s ? ' › ' + x.s.nom : '');

function trouverSection(dit) {
  const q = cle(dit); if (!q) return '';
  const L = RANGEMENTS.map(([k, t]) => [k, cle(k), cle(t)]);
  const x = L.find(l => l[1] === q || l[2] === q) || L.find(l => (' ' + l[2] + ' ').includes(' ' + q + ' '));
  return x ? x[0] : '';
}

/* entrée : ce que dit l'IA ; sortie : { erreur } | { aDemander… } | { produits (fiches prêtes à enregistrer), deja } */
function preparer({ input, rubriques, produits, images = [], trouvees = () => [], droitPrix = false }) {
  const M = (Array.isArray(input.produits) ? input.produits : []).filter(p => p && typeof p === 'object');
  if (!M.length) M.push({});
  if (M.length > MAX) return { erreur: `Trop de produits d’un coup (${M.length}) : ${MAX} au maximum par carte. Prépare les ${MAX} premiers, puis propose la suite après le oui.` };
  const connus = new Map(); for (const p of produits) if (p && !p.fusionneDans) connus.set(cle(p.titre), p);
  const lignes = [], deja = [], notes = [], manque = [];
  for (const m of M) {
    const titre = str(m.nom, 160), qui = titre || 'ce produit';
    const { choix } = trouverRubrique(rubriques, m.rubrique), R = choix.length === 1 ? choix[0] : null;
    const existe = titre && connus.get(cle(titre));
    if (existe && !m.memeNomAccepte) { deja.push({ nom: titre, produitId: existe.id || existe.slug || '', ficheExistante: String(existe.titre || '').replace(/\*\*/g, ''), prixTTC: existe.prixCents != null ? euros(existe.prixCents) : 'sans prix', statut: existe.statut === 'masque' ? 'masqué' : existe.id ? 'visible' : 'dans cette même liste' }); continue; }
    let rangement = trouverSection(m.section);
    if (!rangement && R?.r.slug === 'plateaux-repas') rangement = 'plateaux-jour';
    const tva = [5.5, 10, 20].includes(+m.tva) ? +m.tva : ALCOOL.has(rangement) ? 20 : +(R?.r.tva || 10);
    const prix = !droitPrix ? null : cents(m.prixTTC) ?? (cents(m.prixVenteHT) != null ? Math.round(cents(m.prixVenteHT) * (1 + tva / 100)) : null);
    const achatHt = droitPrix ? cents(m.prixAchatHT) : null;
    const unite = UNITES.includes(m.unite) ? m.unite : '';
    const il = [];
    if (!titre) il.push(['nom', 'Nom du produit']);
    if (!R) il.push(['rubrique', 'Rubrique']);
    if (droitPrix && prix == null && !input.sansPrixAccepte) il.push(['prix', 'Prix de vente TTC']);
    if (!unite) il.push(['unite', 'Vendu par (personne, pièce, portion…)']);
    if (il.length) manque.push({ produit: qui, manque: il.map(x => x[1]), ...(!R && choix.length > 1 ? { rubriquesPossibles: choix.slice(0, 8).map(nomRub) } : {}) });
    const vus = new Set(), photos = (Array.isArray(m.photos) ? m.photos : []).map(n => images[+n - 1]).filter(d => d && !vus.has(d.id) && vus.add(d.id)).map(d => ({ docId: d.id, nom: d.nom }));
    if (titre) photos.push(...trouvees(titre, m.photosTrouvees)); /* photos trouvées par Barbara (server/barbara-photos.js) */
    const ecart = photos.length ? str(m.photosEcart, 200) : '';
    const min = +m.min >= 1 ? Math.round(+m.min) : ['pièce', 'portion'].includes(unite) ? 5 : unite === 'personne' ? (MONDE5.SPECIALITES.includes(R?.s?.slug) ? MONDE5.MIN : 10) : 1;
    const enLigne = m.statut === 'visible' && prix != null && photos.length > 0 && !ecart;
    if (m.statut === 'visible' && !enLigne) notes.push(ecart && prix != null ? `« ${qui} » sera créé MASQUÉ : les photos ne montrent pas exactement le plat, à valider sur la fiche avant de la mettre en ligne.` : `« ${qui} » sera créé MASQUÉ : il manque ${[prix == null ? 'le prix' : '', photos.length ? '' : 'la photo'].filter(Boolean).join(' et ')} pour le mettre en ligne.`);
    if (!droitPrix && [m.prixTTC, m.prixVenteHT, m.prixAchatHT].some(v => cents(v) != null)) notes.push(`Prix de « ${qui} » non repris : cette personne n’a pas le droit « Modifier les prix ».`);
    const accroche = str(m.accroche, 400);
    const sections = (Array.isArray(m.composition) ? m.composition : []).map(s => ({ titre: str(s?.titre, 120), items: (Array.isArray(s?.elements) ? s.elements : []).map(e => str(e, 200)).filter(Boolean).slice(0, 60), paragraphes: [], note: null, apres: null })).filter(s => s.items.length).slice(0, 12);
    const allergenes = [...new Set((Array.isArray(m.allergenes) ? m.allergenes : []).filter(a => ALLERGENES.includes(a)))];
    const fournisseur = droitPrix ? str(m.fournisseur, 80) : '';
    const fiche = {
      titre, rubrique: R?.r.slug || '', sous: R?.s?.slug || '', autresRubriques: [], autresSous: [], rangement, statut: enLigne ? 'visible' : 'masque', unite, min, tva,
      prixCents: prix, coutCents: achatHt != null ? Math.round(achatHt * (1 + tva / 100)) : null, contenuPortion: str(m.contenu, 80), extrait: accroche, description: accroche ? [accroche] : [], sections,
      allergenes, ...(allergenes.length ? { allergenesAuto: true } : {}), regime: ['vegetarien', 'vegan'].includes(m.regime) ? m.regime : '', ...(fournisseur ? { fournisseurs: [fournisseur] } : {}),
    };
    if (titre) connus.set(cle(titre), { titre, prixCents: prix, statut: fiche.statut });
    const section = (RANGEMENTS.find(([k]) => k === rangementDe(fiche)) || [])[1] || '';
    lignes.push({
      fiche, photos, ecart, achatHtCents: achatHt, manque: il, rubriqueNom: R ? nomRub(R) : '',
      /* ce qui restera à compléter sur la fiche (mêmes points que le contrôle « Modification prix et produit ») */
      aCompleter: [photos.length ? '' : 'photo', prix == null ? 'prix de vente' : '', achatHt == null ? 'prix d’achat' : ''].filter(Boolean),
      details: [
        ['Rubrique', (R ? nomRub(R) : '') + (R && section ? ' (' + section + ')' : '')], ['Vendu par', unite ? unite + (min > 1 ? ', minimum ' + min : '') : ''], ['TVA', String(tva).replace('.', ',') + ' %'],
        ['Contenu', fiche.contenuPortion], ['Présentation', accroche], ['Composition', sections.map(s => s.titre + ' : ' + s.items.join(', ')).join(' · ')], ['Allergènes (à vérifier en cuisine)', allergenes.join(', ')],
        ['Régime', { vegetarien: 'végétarien', vegan: 'végan' }[fiche.regime] || ''], ['Fournisseur (interne)', fournisseur], ['Photo', photos.filter(p => p.docId).map(p => p.nom).join(', ')],
      ].filter(d => d[1]),
    });
  }
  return { lignes, deja, notes, manque, rubriques: rubriques.filter(r => r.slug !== 'lieux').map(r => r.nom + ((r.sous || []).length ? ' (' + r.sous.map(s => s.nom).join(', ') + ')' : '')) };
}

module.exports = { OUTIL, UNITES, MAX, preparer, trouverRubrique, trouverSection };
