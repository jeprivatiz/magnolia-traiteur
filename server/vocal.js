'use strict';
/*
 * Assistant vocal de démonstration (Jean-Luc, 2026-12-03) : sur le site, un micro 🎤 que seul Jean-Luc voit
 * (code secret tapé une fois sur l'appareil, ou session back-office). Il parle naturellement
 * (« montre les végétariens », « ajoute 4 Maharani », « ouvre le panier ») ; l'IA traduit la phrase en actions
 * simples que le navigateur exécute (public/js/vocal.js). Jamais de paiement à la voix : on s'arrête au récapitulatif.
 * Le serveur revérifie tout : plateau existant et visible, quantité entre 1 et 200, filtres connus.
 */
const { titreTexte } = require('./util');

const FILTRES = { chaud: 'À réchauffer', froid: 'Prêt à déguster', halal: 'Halal', casher: 'Casher', vege: 'Végétarien', vegan: 'Végan', coffret: 'Coffrets à partager', plateau: 'Plateaux à partager' };
const CIBLES = ['haut', 'plateaux', 'coffrets', 'zone', 'avis', 'questions', 'accueil', 'page-plateaux'];

/* ---------- recherche tolérante dans TOUT le catalogue visible (Jean-Luc, 2026-12-13 : « couscous partie » répondait
   « pas de couscous », « cocktail français » menait aux plateaux repas, « paella partie » → « pas de paella ») ----------
   Accents ignorés, pluriels, fautes de frappe ou de dictée (1 à 2 lettres), synonymes (« partie » = « party »…).
   Le résultat (pages d'univers et de spécialités + fiches les plus proches) est donné à l'IA avec la phrase. */
const normV = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const singulier = w => w.length > 3 ? w.replace(/(eaux|aux)$/, m => m === 'eaux' ? 'eau' : 'al').replace(/[sx]$/, '') : w;
const MOTS_VIDES = new Set(('je j tu il elle on nous vous ils me m te t se s moi ce c ca cela ceci qu que qui quoi quel quelle quels quelles est sont etre ai a as avez avons ont avoir y en un une des de du d la le les l au aux et ou mais donc pour par sur sous dans chez avec mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs '
  + 'voudrais voudrait voudrions veux veut vouloir aimerais aimerait souhaite souhaiterais souhaitons cherche cherchons recherche besoin faut faudrait peux peut pouvez pourriez pourrais '
  + 'montre montrez montrer donne donnez donner dis dites propose proposez proposer avez faites faire fait ouvre ouvrez ouvrir affiche affichez voir vois trouve trouver '
  + 'bonjour bonsoir merci svp plait stp oui non alors bien tres plus moins tout tous toute toutes autre autres genre style type quelque chose truc '
  + 'renseignement renseignements information informations info infos savoir connaitre combien coute coutent prix tarif tarifs commander commande '
  + 'personne personnes pers invite invites convive convives gens environ pas ne n site magnolia traiteur').split(' '));
/* synonymes : chaque mot dit peut aussi correspondre à ces mots (après normalisation et singulier) */
const SYNONYMES = {
  partie: ['party'], parti: ['party'], parte: ['party'], partis: ['party'], fete: ['party', 'anniversaire'],
  paela: ['paella'], paelia: ['paella'], payella: ['paella'], couscou: ['couscous'], kouskous: ['couscous'],
  francai: ['francais'], france: ['francais'], francaise: ['francais'],
  dinatoire: ['cocktail'], aperitif: ['apero', 'cocktail'], apero: ['aperitif', 'cocktail'], petit: [], four: ['cocktail', 'piece'],
  oriental: ['couscous', 'maghreb'], orientale: ['couscous', 'maghreb'], marocain: ['couscous', 'maghreb'], tajine: ['couscous', 'maghreb'], maghreb: ['couscous'],
  espagnol: ['paella'], espagne: ['paella'],
  creole: ['antillais'], antille: ['antillais'], martiniquais: ['antillais'], guadeloupeen: ['antillais'], accra: ['acra', 'antillais'], acra: ['accra'],
  liban: ['libanais'], mezze: ['libanais', 'mezzes'], chine: ['chinois'], asiatique: ['chinois', 'japonais'], inde: ['indien'], italie: ['italien'], pizza: ['italien', 'pizzaiolo'],
  pate: ['italien'], afrique: ['africain'], senegalais: ['africain'], japon: ['japonais'], sushi: ['japonais', 'sushis'], maki: ['sushi', 'japonais'], nepal: ['nepalais'],
  vegetarienne: ['vegetarien'], vegan: ['vegane', 'vegetarien'], vegane: ['vegan', 'vegetarien'], veggie: ['vegetarien'],
  vin: ['cave', 'boisson'], champagne: ['cave', 'boisson'], alcool: ['cave', 'boisson'], soft: ['boisson'], biere: ['boisson'], boire: ['boisson'], boisson: ['cave'],
  serveur: ['personnel', 'service'], serveuse: ['personnel', 'serveur'], hotesse: ['personnel'], barman: ['personnel'], maitre: ['personnel'], staff: ['personnel'],
  dj: ['musique'], musicien: ['musique'], orchestre: ['musique'], chanteur: ['musique'], spectacle: ['musique'],
  salle: ['lieu', 'lieux'], lieu: ['lieux', 'salle'], peniche: ['lieux', 'bateau'], bateau: ['lieux', 'peniche'], privatiser: ['lieux'],
  location: ['mobilier', 'materiel'], louer: ['location', 'mobilier'], chaise: ['mobilier'], table: ['mobilier'], nappe: ['mobilier'], vaisselle: ['mobilier'], verre: ['mobilier', 'indispensable'],
  gateau: ['dessert', 'douceur'], dessert: ['douceur'], sucre: ['douceur', 'dessert'], sucree: ['douceur', 'sucre'], patisserie: ['dessert', 'douceur'],
  brunch: ['petit', 'dejeuner'], viennoiserie: ['petit', 'dejeuner'], croissant: ['petit', 'dejeuner'],
  huitre: ['fruit', 'mer', 'grand', 'large'], crustace: ['fruit', 'mer'], homard: ['fruit', 'mer'], langouste: ['fruit', 'mer'],
  bureau: ['plateau', 'repa'], lunchbox: ['plateau', 'repa'], repa: ['repas'], plateaux: ['plateau'],
  noel: ['noel'], reveillon: ['noel'], mariage: ['buffet', 'cocktail'], seminaire: ['entreprise'], entreprise: ['entreprise'], soiree: ['cocktail'],
  halal: ['halal'], casher: ['casher'], kasher: ['casher'], cacher: ['casher'],
};
function motsDe(q) {
  return normV(q).split(' ').map(singulier).filter(w => w && !MOTS_VIDES.has(w) && !/^\d+$/.test(w));
}
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let mini = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < mini) mini = cur[j]; }
    if (mini > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
/* qualité de la ressemblance entre un mot dit et un mot du catalogue : 1 exact, 0,8 début de mot ou synonyme, 0,6 faute de frappe */
function ressemble(w, t) {
  if (w === t) return 1;
  if (w.length >= 4 && t.length >= 4 && (t.startsWith(w) || w.startsWith(t))) return 0.8;
  if (w.length >= 5 && t.length >= 4) { const d = distance(w, t, w.length >= 8 ? 2 : 1); if (d <= (w.length >= 8 ? 2 : 1)) return 0.6; }
  return 0;
}
const toks = t => [...new Set(normV(t).split(' ').map(singulier).filter(w => w.length > 1))];

/* index : pages (univers, spécialités, pages utiles, lieux) + toutes les fiches visibles */
function indexVocal(c, liste = []) {
  const euroP = p => p.prixCents == null ? (p.prixAffiche || 'prix sur demande') : euro(p.prixCents) + (p.unite ? ' / ' + p.unite : '') + (p.min > 1 ? ` (minimum ${p.min})` : '');
  const items = [];
  const rubs = (c.rubriques || []).filter(r => r.statut !== 'masque');
  const rubNom = slug => (rubs.find(r => r.slug === slug) || {}).nom || '';
  for (const r of rubs) {
    items.push({ id: 'page:' + r.slug, genre: 'univers', nom: r.nom, href: '/' + r.slug, info: String(r.chapo || r.introTexte || r.seoDescription || '').slice(0, 160), t1: toks(r.nom), t2: toks(r.titrePage || ''), t3: toks([r.chapo, r.accroche, r.introTitre, r.introTexte, r.seoDescription].join(' ')) });
    for (const x of (r.sous || []).filter(x => x.statut !== 'masque')) {
      items.push({ id: 'page:' + r.slug + '/' + x.slug, genre: 'spécialité (' + r.nom + ')', nom: x.nom, href: '/' + r.slug + '/' + x.slug, info: String(x.chapo || '').slice(0, 160), t1: toks(x.nom + ' ' + (x.titrePage || '')), t2: toks([r.nom, x.pays, ...(x.mots || [])].join(' ')), t3: toks(x.chapo || '') });
    }
  }
  for (const [nom, href, mots] of [
    ['Demander un devis (formulaire)', '#devis', 'devis demande demander estimation estimatif conseil projet evenement'],
    ['Nos zones de livraison', '/zone-de-livraison', 'livraison livrer livrez zone frais livraison offerte gratuite'],
    ['Avis clients', '/temoignages', 'avis temoignage note google'],
    ['La maison (qui sommes-nous)', '/maison', 'maison qui sommes nous equipe histoire'],
    ['Comment commander', '/comment-commander', 'comment commander etape commande acompte paiement'],
    ['Contact', '/contact', 'contact contacter telephone appeler adresse email mail'],
    ['Votre anniversaire avec Magnolia', '/anniversaire', 'anniversaire anniv birthday fete'],
    ['Réceptions d’entreprise', '/entreprises', 'entreprise seminaire societe corporate professionnel'],
    ['La boutique (tout le catalogue)', '/boutique', 'boutique catalogue tout produit'],
    ['Ma sélection (panier)', '/ma-selection', 'panier selection'],
    ['Lieux de réception à privatiser', '/lieux', 'lieux lieu salle privatiser reception peniche bateau'],
  ]) items.push({ id: 'page:' + href.replace(/^[/#]/, ''), genre: 'page', nom, href, info: '', t1: toks(nom), t2: toks(mots), t3: [] });
  for (const l of (c.lieux || []).filter(l => l.statut !== 'masque' && l.slug)) {
    items.push({ id: 'lieu:' + l.slug, genre: 'lieu de réception', nom: l.nom, href: '/lieux/' + l.slug, info: [l.ville, l.capacite ? 'capacité ' + l.capacite : '', l.prixTexte].filter(Boolean).join(', ').slice(0, 120), t1: toks(l.nom), t2: toks(['lieu salle', l.type, l.ville].join(' ')), t3: toks(String(l.description || '').slice(0, 300)) });
  }
  const parPlateau = new Map(liste.map(x => [x.slug, x]));
  for (const p of (c.produits || []).filter(p => p.statut !== 'masque' && p.slug)) {
    const r = rubs.find(x => x.slug === p.rubrique), sous = r && p.sous ? (r.sous || []).find(x => x.slug === p.sous && x.statut !== 'masque') : null;
    const ou = [rubNom(p.rubrique), sous?.nom, ...(p.autresRubriques || []).map(rubNom)].filter(Boolean);
    items.push({ id: p.slug, genre: 'fiche', nom: titreTexte(p.titre || ''), href: parPlateau.get(p.slug)?.href || (p.formatDe ? `/${p.rubrique}/${p.formatDe}?format=${p.slug}` : `/${p.rubrique}/${p.slug}`), info: euroP(p) + (ou.length ? ' · ' + ou.join(' › ') : ''),
      t1: toks(p.titre), t2: toks(ou.join(' ') + ' ' + (sous ? (sous.mots || []).join(' ') : '')), t3: toks([p.extrait, ...(p.sections || []).map(s => s.titre), ...(p.groupes || []).flatMap(g => (g.options || []).map(o => o.label))].join(' ')).slice(0, 80) });
  }
  return items;
}

/* les éléments les plus proches de la phrase : pages d'abord à score égal (elles regroupent toute une gamme) */
function chercher(items, phrase, n = 30) {
  const mots = [...new Set(motsDe(phrase))].slice(0, 12);
  if (!mots.length) return [];
  const alt = mots.map(w => [w, ...(SYNONYMES[w] || [])]);
  const memo = new Map();
  const note = (slot, tokens) => {
    let best = 0;
    for (const t of tokens) {
      const k = slot + '|' + t;
      let v = memo.get(k);
      if (v === undefined) { v = 0; alt[slot].forEach((a, i) => { const r = ressemble(a, t) * (i ? 0.8 : 1); if (r > v) v = r; }); memo.set(k, v); }
      if (v > best) best = v; if (best === 1) break;
    }
    return best;
  };
  const res = [];
  for (const it of items) {
    let score = 0, trouves = 0, titre = false;
    for (let i = 0; i < alt.length; i++) {
      const n1 = 3 * note(i, it.t1), s = Math.max(n1, 2 * note(i, it.t2), 1 * note(i, it.t3));
      if (s > 0) { score += s; trouves++; } if (n1 >= 1.8) titre = true;
    }
    if (!score) continue;
    if (trouves === alt.length && alt.length > 1 && titre) score += 2; /* tous les mots retrouvés, dont un dans le nom */
    if (it.genre !== 'fiche') score += 0.5;
    res.push({ it, score });
  }
  return res.sort((a, b) => b.score - a.score).filter((x, i, A) => x.score >= Math.min(2.4, A[0].score * 0.4)).slice(0, n).map(x => x.it);
}
const euro = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

/* code par défaut : 4 chiffres tirés au hasard au premier démarrage (le dépôt est public : pas de code écrit en dur) */
const nouveauCode = () => String(1000 + require('crypto').randomInt(9000));
const codeValide = v => /^\d{4,8}$/.test(String(v || ''));

/* plateaux et coffrets de la page Plateaux repas, avec ce qu'il faut pour les ajouter au panier sans passer par la fiche */
function plateauxVocal(c) {
  const FM = require('./plateaux-froids-monde'), CMDP = require('./commande-plateaux');
  const rubNom = slug => (c.rubriques.find(r => r.slug === slug) || {}).nom || slug;
  const vis = p => p && p.statut !== 'masque' && !p.bientot;
  const out = [];
  for (const p of (c.byRub.get('plateaux-repas') || []).filter(vis)) {
    out.push({ p, href: '/plateaux-repas/' + p.slug, coffret: false, temp: FM.temperatureDe(p), halal: !!FM.halalDe(p), vege: !!FM.vegeDe(p), vegan: !!FM.veganDe(p), casher: !!FM.casherDe(p) });
  }
  for (const p of (c.byRub.get('coffrets-plateaux') || []).filter(vis)) {
    const avec = CMDP.coffretAvecPlateaux(p);
    const partage = /coffret/i.test(p.unite || '') || (!/plateau/i.test(p.unite || '') && /^coffret/i.test(titreTexte(p.titre || ''))) ? 'coffret' : 'plateau';
    out.push({ p, href: avec ? '/plateaux-repas/' + p.slug : `/${p.rubrique}/${p.slug}`, coffret: true, partage, avec, vege: p.regime === 'vegetarien' || p.regime === 'vegan', vegan: p.regime === 'vegan' });
  }
  return out.map(x => {
    const p = x.p, choix = (p.groupes || []).filter(g => !g.compris && !g.facultatif && (g.options || []).length > 1);
    return { ...x, slug: p.slug, nom: titreTexte(p.titre || ''), choix: choix.map(g => g.titre || 'choix'),
      ligne: { slug: p.slug, titre: p.titre, photo: p.photos?.[0]?.src || p.video?.poster || '', rubrique: rubNom(p.rubrique), unite: p.unite, min: p.min || 1,
        minCmd: p.minCommandeCents || (x.avec ? CMDP.MIN_CMD_COFFRETS : 0), minSpe: p.minCommandeSpeCents || 0, speNom: p.minCommandeSpeCents ? (p.minCommandeSpeNom || '') : '',
        ...(x.avec ? { avecPlateaux: true } : {}), prixCents: p.prixCents } };
  });
}

/* noms des fournisseurs : jamais lus au client (garde-fou en plus de la consigne) */
function fournisseursDe(c) {
  const S = new Set(['metro', 'gourmanding', 'ds distribution', 'solia', 'auchan', 'le cercle', 'lecercle', 'promocash', 'transgourmet', 'davigel', 'brake']);
  for (const p of c?.produits || []) for (const f of [...(p.fournisseurs || []), p.fournisseur, p.nomFournisseur]) { const n = normV(typeof f === 'string' ? f : f?.nom); if (n.length >= 4) S.add(n); }
  return [...S];
}

const historiqueNet = h => (Array.isArray(h) ? h : []).slice(-4).map(x => ({ d: String(x?.d || '').slice(0, 300), r: String(x?.r || '').slice(0, 400) })).filter(x => x.d);

function prompt({ phrase, page, panier, liste, trouves = [], pages = [], historique = [] }) {
  const L = liste.map(x => [x.slug, x.nom, x.coffret ? (x.partage === 'coffret' ? 'coffret à partager' : 'plateau à partager') : 'plateau repas individuel',
    x.p.prixCents == null ? '' : euro(x.p.prixCents) + ' / ' + (x.p.unite || 'unité'),
    x.temp === 'chaud' ? 'à réchauffer' : x.temp === 'froid' ? 'prêt à déguster' : '', x.halal ? 'halal' : '', x.vegan ? 'végan' : x.vege ? 'végétarien' : '', x.casher ? 'casher' : '',
    x.choix.length ? 'à composer sur sa fiche (' + x.choix.join(', ') + ')' : ''].filter(Boolean).join(' | ')).join('\n');
  const P = pages.map(x => `${x.id} | ${x.nom} | ${x.genre}${x.info ? ' | ' + x.info : ''}`).join('\n');
  const T = trouves.map(x => `${x.id} | ${x.nom} | ${x.genre}${x.info ? ' | ' + x.info : ''}`).join('\n');
  const H = historique.map(x => `Client : ${x.d}\nToi : ${x.r}`).join('\n');
  return `Tu es l'assistant vocal du site de Magnolia Traiteur (traiteur événementiel livré 7 j/7 à Paris et en Île-de-France : cocktails et buffets français, saveurs du monde dont paëlla party, couscous party, buffets antillais, libanais, chinois, indien, africain, italien, japonais ; plateaux repas ; plateaux de fruits de mer ; boissons ; desserts et animations ; personnel, musique, mobilier, lieux de réception). Un client te parle en français (la dictée peut déformer les mots : « partie » = « party », « paella » = « paëlla »…). Ton rôle : le renseigner correctement et l'emmener sur la bonne page.
Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"actions":[...],"reponse":"réponse en français, au vouvoiement, lue à voix haute (2 phrases courtes max, 40 mots max, pas d'emoji)","question":false}

Règles importantes :
- Tu connais TOUT le catalogue ci-dessous (pages d'univers et de spécialités, fiches trouvées pour la phrase, plateaux repas). Ne te limite pas aux plateaux repas.
- Ne dis JAMAIS « nous n'en avons pas » ou « pas de … ici » si quelque chose d'approchant figure dans les listes : emmène le client vers la page ou la fiche la plus proche et dis-le simplement (ex. « couscous party » → la page Couscous party ; « cocktail français » → la page Cocktails & buffets français ; « paella party » → la page Paëlla party).
- Une demande générale (une cuisine, un type de prestation) → ouvre la PAGE de l'univers ou de la spécialité, pas une fiche au hasard. Une demande précise (un produit nommé) → ouvre sa fiche.
- Si la demande est ambiguë ou trop vague, pose UNE question de précision (mets "question":true), en proposant 2 ou 3 choix concrets tirés des listes ; tu peux en même temps ouvrir la page la plus probable.
- Seulement si tu ne trouves vraiment rien d'approchant, ou si le client veut un devis : action {"type":"devis"} (ouvre le formulaire « Demander un devis ») et dis-lui qu'il peut y décrire son projet.
- Les prix sont TTC (dis « TTC »). Ne cite que des prix écrits dans les listes, n'en invente jamais. Ne cite jamais de fournisseur, de marque de grossiste ni de prix d'achat.
- On ne paie JAMAIS à la voix : le client finit lui-même.

Actions possibles (dans l'ordre où elles doivent s'exécuter) :
- {"type":"ouvrir","id":"..."} : ouvre une page ou une fiche (identifiant pris dans les listes ci-dessous : pages « page:… », lieux « lieu:… » ou fiches).
- {"type":"devis"} : ouvre le formulaire « Demander un devis ».
- {"type":"filtrer","filtres":[...]} : (page Plateaux repas seulement) allume les filtres. Valeurs : ${Object.entries(FILTRES).map(([k, v]) => `"${k}" (${v})`).join(', ')}. "chaud" et "froid" s'excluent ; "coffret" ou "plateau" s'utilisent seuls. Liste vide = tous les plateaux.
- {"type":"montrer","slugs":[...]} : (plateaux repas seulement) n'affiche que ces plateaux de la page Plateaux repas (ex. « les plateaux indiens »). Liste vide = tout réafficher.
- {"type":"ajouter","slug":"...","qte":nombre} : (plateaux repas et coffrets seulement) ajoute au panier (« ajoute 4 Maharani »). Sans nombre dit : 1. Pour les autres prestations, ouvre leur fiche : le client choisit lui-même la quantité.
- {"type":"retirer","slug":"..."} : enlève du panier. {"type":"vider"} : vide le panier.
- {"type":"panier"} : ouvre le panier (« Ma sélection »). {"type":"commander"} : ouvre le panier sur le formulaire (« je valide »).
- {"type":"aller","cible":"..."} : partie de la page Plateaux repas : "haut", "plateaux", "coffrets", "zone", "avis", "questions", "accueil" (page d'accueil), "page-plateaux".
Ne parle de plateaux repas (livrés au bureau, individuels) que si le client en parle ou si sa demande s'y rapporte vraiment.

Page actuelle : ${page || '/'}
Panier actuel : ${panier.length ? panier.map(l => `${l.qte} × ${l.slug}`).join(', ') : 'vide'}
${H ? `\nDébut de la conversation (le client répond peut-être à ta question) :\n${H}\n` : ''}
Univers, spécialités et pages du site (identifiant | nom | type | présentation) :
${P}

Trouvé dans le catalogue pour cette phrase, du plus proche au moins proche (identifiant | nom | type | prix TTC · où) :
${T || '(rien de proche : pose une question de précision ou propose le formulaire de devis)'}

Plateaux repas et coffrets (identifiant | nom | type | prix TTC | particularités) :
${L}

Phrase du client : """${String(phrase).slice(0, 500)}"""`;
}

/* ne garde que des actions sûres et connues ; un plateau « à composer » ne s'ajoute pas tout seul : on ouvre sa fiche */
function nettoyer(rep, liste, items = [], fournisseurs = []) {
  const par = new Map(liste.map(x => [x.slug, x]));
  const parId = new Map(items.map(x => [x.id, x]));
  const actions = [];
  let note = '';
  for (const a of (Array.isArray(rep?.actions) ? rep.actions : []).slice(0, 12)) {
    const t = String(a?.type || '');
    const cle = String(a?.id || a?.slug || '');
    if (t === 'filtrer') actions.push({ type: t, filtres: [...new Set((Array.isArray(a.filtres) ? a.filtres : []).map(String).filter(f => FILTRES[f]))] });
    else if (t === 'montrer') actions.push({ type: t, slugs: (Array.isArray(a.slugs) ? a.slugs : []).map(String).filter(s => par.has(s)).slice(0, 60) });
    else if (t === 'ouvrir' && par.has(cle)) actions.push({ type: t, href: par.get(cle).href, nom: par.get(cle).nom });
    else if (t === 'ouvrir' && parId.has(cle)) { const x = parId.get(cle); actions.push(x.href === '#devis' ? { type: 'devis' } : { type: t, href: x.href, nom: x.nom }); }
    else if (t === 'devis') actions.push({ type: t });
    else if (t === 'ajouter' && par.has(a.slug)) {
      const x = par.get(a.slug), qte = Math.min(200, Math.max(1, Math.round(+a.qte || 1)));
      if (x.choix.length) { actions.push({ type: 'ouvrir', href: x.href, nom: x.nom }); note = `Le ${x.nom} se compose sur sa fiche : choisissez ${x.choix.map(c => c.toLowerCase().replace(/^votre /, 'votre ')).join(', ')}.`; }
      else actions.push({ type: t, qte, nom: x.nom, ligne: { ...x.ligne, qte } });
    } else if (t === 'ajouter' && parId.has(a.slug) && parId.get(a.slug).genre === 'fiche') {
      const x = parId.get(a.slug); actions.push({ type: 'ouvrir', href: x.href, nom: x.nom }); note = note || `Voici la fiche ${x.nom} : choisissez la quantité puis ajoutez-la à votre sélection.`;
    } else if (t === 'retirer' && par.has(a.slug)) actions.push({ type: t, slug: a.slug, nom: par.get(a.slug).nom });
    else if (t === 'vider' || t === 'panier' || t === 'commander') actions.push({ type: t });
    else if (t === 'aller' && CIBLES.includes(a.cible)) actions.push({ type: t, cible: a.cible });
  }
  let reponse = String(rep?.reponse || '').replace(/[<>]/g, '').trim().slice(0, 400);
  /* garde-fou : un nom de fournisseur ne doit jamais être lu au client */
  if (reponse && fournisseurs.some(f => new RegExp('\\b' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(normV(reponse)))) reponse = actions.length ? 'Voici ce que nous vous proposons.' : '';
  const question = !!rep?.question || (!actions.length && /\?\s*$/.test(reponse));
  /* rien de faisable et pas de question : on n'abandonne pas le client, on lui ouvre la demande de devis */
  if (!actions.length && !question && !note) {
    actions.push({ type: 'devis' });
    return { actions, question: false, reponse: (reponse ? reponse + ' ' : '') + 'Décrivez-nous votre projet dans la demande de devis : nous vous répondons rapidement.' };
  }
  return { actions, question, reponse: note || reponse || (actions.length ? 'Voici.' : 'Pouvez-vous me préciser ce que vous cherchez ?') };
}

module.exports = { FILTRES, nouveauCode, codeValide, plateauxVocal, indexVocal, chercher, motsDe, fournisseursDe, historiqueNet, prompt, nettoyer };
