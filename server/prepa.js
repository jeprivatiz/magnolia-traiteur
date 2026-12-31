'use strict';
/* Prépa de commande (Jean-Luc, 2026-11-27) — INTERNE : le bon de préparation envoyé à la cuisine / au service préparation.
   Pré-rempli depuis le devis signé (ou la facture), la fiche client et sa demande ; tout reste modifiable.
   Jamais de prix sur le bon. Une colonne « Quantité à préparer » est prévue : Jean-Luc donnera plus tard les quantités détaillées. */
const { esc, nomPropre, accordUnite } = require('./util');
const LC = require('./livraison-client');
const { estLivraison } = require('./devis');
const PM = require('./plateaux-metro');
const SEC = require('../public/js/devis-sections.js');
const DEF = require('./definitions'); /* ce que contient chaque produit (Jean-Luc, 2026-12-29) */

/* Bon de préparation regroupé par thème (Jean-Luc, 2026-12-08) : Traiteur, puis Options, puis Boissons, et à la fin
   les prestations sans préparation culinaire (DJ, photobooth, lieu…). Le personnel reste dans son encadré « Équipe ». */
const THEMES = [
  ['traiteur', 'Traiteur'],
  ['options', 'Options'],
  ['boissons', 'Boissons'],
  ['sanscuisine', 'Prestations sans préparation culinaire'],
];
const RUB_SANS_CUISINE = new Set(['musique-animations', 'lieux']);
const normT = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const TITRES_THEME = new Set(THEMES.map(([, t]) => normT(t)));
function themeDe(l, bySlug = new Map()) {
  if (l.fraisLieu || /^frais de nettoyage\b/i.test(l.designation || '')) return 'sanscuisine'; /* nettoyage du lieu */
  if (l.liste === 'softs') return 'boissons';
  if (/gla[cç]ons?\b/i.test(l.designation || '')) return 'boissons';
  if (['materiel', 'nappes', 'kit'].includes(l.liste)) return 'options';
  const p = bySlug.get(l.produit);
  if (/^lieu-/.test(l.produit || '') || (p && (RUB_SANS_CUISINE.has(p.rubrique) || (!SEC.sectionDe(l, x => bySlug.get(x)) && false)))) return 'sanscuisine';
  if (p && (p.autresRubriques || []).some(r => RUB_SANS_CUISINE.has(r)) && !['cocktails-buffets', 'animations-salees', 'douceurs'].includes(p.rubrique)) return 'sanscuisine';
  const k = SEC.sectionDe(l, x => bySlug.get(x));
  if (k === 'alcool' || k === 'softs') return 'boissons';
  if (k === 'options') return 'options';
  if (k === 'lieu') return 'sanscuisine';
  return 'traiteur';
}
/* range les lignes sous les 4 thèmes (ordre gardé dans chaque thème) ; les intertitres du devis (« Buffet & cocktail »…) et les anciens titres de thème
   sont remplacés, un intertitre écrit à la main reste devant la ligne qui le suit */
function grouperLignes(lignes = [], bySlug = new Map()) {
  const G = new Map(THEMES.map(([k]) => [k, []]));
  let attente = [];
  for (const l of lignes) {
    if (l.type === 'titre') {
      const n = normT(l.designation);
      if (!n || TITRES_THEME.has(n) || SEC.cleTitre({ designation: l.designation })) continue;
      attente.push(l); continue;
    }
    G.get(themeDe(l, bySlug)).push(...attente, l); attente = [];
  }
  const out = [];
  for (const [k, t] of THEMES) { const L = G.get(k); if (L.length) out.push({ id: 'th-' + k, type: 'titre', theme: k, designation: t }, ...L); }
  return out;
}

const ROLES = [
  ['regisseurs', 'Régisseur(s)'],
  ['livreurs', 'Livraison'],
  ['personnel', 'Personnel sur l’événement'],
];
/* bon de récupération (Jean-Luc, 2026-11-27) : une seule équipe, les livreurs qui reprennent le matériel */
const ROLE_RECUP = ['recuperateurs', 'Récupération'];
const ROLES_MSG = [...ROLES, ROLE_RECUP];
const HORAIRES = [
  ['depart', 'Départ du laboratoire'],
  ['livraison', 'Livraison sur place'],
  ['debut', 'Début du service'],
  ['fin', 'Fin du service'],
  ['reprise', 'Reprise du matériel'],
];
const RG = require('./regimes'), NOTE_MAX = 4000; /* une consigne d'allergie n'est jamais coupée */
const s = (v, n = 200) => String(v ?? '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const txt = (v, n = 3000) => String(v ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const rid6 = () => Math.random().toString(36).slice(2, 8);
/* pluriel de l'unité (Jean-Luc, 2026-11-27 : « 3 nappes ») : premier mot au pluriel dès 2 ; abréviations inchangées */
const nomUnite = accordUnite; /* règle commune (server/util.js) */
const qteTexte = l => { const q = l.qteDevis; if (q === '' || q == null) return ''; return `${String(q).replace('.', ',')} ${nomUnite(q, l.unite)}`.trim(); };

/* ligne de personnel du devis (serveur, maître d'hôtel, régisseur…) : pas à préparer en cuisine, rappelée dans le cadre « Équipe » */
const RUB_PERSONNEL = 'personnel';
const estPersonnelL = (l, bySlug) => l.personnel === true || (() => { const p = bySlug.get(l.produit); return !!(p && (p.rubrique === RUB_PERSONNEL || (p.autresRubriques || []).includes(RUB_PERSONNEL))); })();

/* allergènes des produits de la commande (fiches du catalogue) */
function allergenesDe(lignes, bySlug) {
  const set = new Set();
  for (const l of lignes || []) { const p = bySlug.get(l.produit); for (const a of [...(p?.allergenes || []), ...(p?.allergenesPlateaux || [])]) set.add(a); } /* + plateaux achetés de la formule (2026-12-08) */
  return [...set].sort((a, b) => a.localeCompare(b, 'fr'));
}


/* Détail par produit (Jean-Luc, 2026-11-27) :
   - buffets / formules : ce que le client a choisi (entrées, plats, desserts…) avec le nombre de chacun ;
   - Pack softs en individuel : liste déroulante de tous les softs + nombre ;
   - Matériel traiteur : liste déroulante de tout le matériel + nombre. */
const LISTES = { softs: 'Softs', materiel: 'Matériel', nappes: 'Nappes', kit: 'Composants du pack', compo: 'Choix du client' };
/* nappes (Jean-Luc, 2026-11-27) : couleur, extensible ou non, taille + nombre */
const NAPPES_COULEURS = ['Blanche', 'Noire'];
const NAPPES_TYPES = ['Non extensible', 'Extensible'];
function listeDe(slug, titre) {
  const t = String(titre || '').toLowerCase();
  if (/pack-softs?/.test(slug || '') || /pack\s+softs?/.test(t)) return 'softs';
  if (/^materiel-traiteur/.test(slug || '') || /mat[ée]riel traiteur/.test(t)) return 'materiel';
  if (/nappe|nappage/.test(slug || '') || /\bnapp(e|es|age)\b/.test(t)) return 'nappes';
  return '';
}
/* choix du client d'une ligne : mode « en portions » = nombre choisi ; sinon chaque choix pour toute la quantité (modifiable) */
function compoDe(l, p) {
  const out = [];
  for (const g of p?.groupes || []) {
    /* « N pièces par personne » réparties entre les choix (buffet chinois : 6 entrées = 1 de chaque, 1 brochette = 3 du même style) */
    const nb = (l.choix?.[g.id] || []).length, tot = (Number(l.qte) || 0) * (+g.parPersonne || 0);
    const parChoix = g.mode !== 'quantites' && /pi[eè]ce/.test(g.uniteQuantite || '') && nb && tot && tot % nb === 0 ? tot / nb : null;
    for (const id of l.choix?.[g.id] || []) {
      const [oid, n] = String(id).split(':'); const o = (g.options || []).find(x => x.id === oid);
      if (!o) continue;
      out.push({ groupe: nomGroupe(g), nom: s(o.label, 120), n: g.mode === 'quantites' || (g.mode === 'gateaux' && n) ? Math.max(0, Math.round(+n || 0)) : parChoix ?? (Number(l.qte) || '') });
    }
  }
  return out;
}
/* ligne de nappes du devis (Jean-Luc, 2026-11-27) : taille, couleur et extensible ou non repris du nom quand il les donne, nombre = quantité du devis */
const tailleNappe = t => { const m = /(\d+\s*[×x]\s*\d+\s*cm|[ØO]\s*\d+\s*cm)/i.exec(String(t || '')); return m ? m[1].replace(/\s*[×x]\s*/, ' × ').replace(/\s+cm/, ' cm') : ''; };
function itemsNappe(designation, qte) {
  const t = String(designation || '').toLowerCase();
  return [{ nom: tailleNappe(designation) || '170 × 250 cm', couleur: /noir/.test(t) ? 'Noire' : 'Blanche', type: /extensible/.test(t) && !/non[ -]extensible/.test(t) ? 'Extensible' : 'Non extensible', n: Number(qte) || '' }];
}
/* « À récupérer » (Jean-Luc, 2026-11-27) : le matériel loué (tables, nappes, mobilier, indispensables) est coché d'office ; la nourriture et les boissons non */
const RUB_RECUP = ['indispensables', 'mobilier-a-la-location'];
function recupDefaut(l, p) {
  const liste = l?.liste || listeDe(l?.produit, l?.designation);
  if (liste === 'softs' || liste === 'compo') return false;
  if (/chauffeur|livraison|pack traiteur/i.test(String(l?.designation || p?.titre || ''))) return false;
  return liste === 'materiel' || liste === 'nappes' || !!(p && (RUB_RECUP.includes(p.rubrique) || (p.autresRubriques || []).some(r => RUB_RECUP.includes(r))));
}
/* tout ce qui est écrit sur le devis devient une ligne à cocher (Jean-Luc, 2026-11-28 : « il ne faut rien oublier ») :
   « Colombo de poulet × 30, Coq roussi × 22, Riz nature… » → un élément par choix, avec son groupe (Plats, Accompagnements…) et son nombre.
   Seulement quand c'est une liste de choix (un « × N » ou un nom d'option de la fiche) ; une phrase de description reste telle quelle. */
const normC = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function itemsDepuisDetail(l, p) {
  const brut = String(l?.detail || ''); if (!brut.trim()) return null;
  const [txtChoix, ...reste] = brut.split(/\s+—\s+(?=Note\s*:)/);
  const segs = txtChoix.split(/\s*[,;\n]\s*|\s+·\s+/).map(x => x.trim()).filter(Boolean);
  if (!segs.length) return null;
  const opts = []; for (const g of p?.groupes || []) for (const o of g.options || []) opts.push({ g, k: normC(o.label), label: s(o.label, 120) });
  const lus = segs.map(seg => {
    const m = /^(.*?)\s*[×x]\s*(\d+(?:[.,]\d+)?)\s*$/.exec(seg), nom = (m ? m[1] : seg).replace(/^[-•]\s*/, '').trim();
    const o = opts.find(x => x.k && x.k === normC(nom));
    return { nom: o ? o.label : nom, groupe: o ? nomGroupe(o.g) : '', n: m ? +m[2].replace(',', '.') : o && o.g.mode !== 'quantites' ? (Number(l.qteDevis) || '') : '', sur: !!(m || o) };
  });
  if (!lus.some(x => x.sur) || lus.some(x => x.nom.length > 90)) return null;
  return { items: lus.map(({ sur, ...x }) => x).filter(x => x.nom), detail: reste.join(' — ') };
}
/* bon enregistré avant l'arrivée d'une liste (nappes, softs, matériel) : on la rajoute sur ses lignes, sans toucher au reste */
function completerLignes(lignes = [], bySlug = new Map()) {
  return lignes.map(l => {
    if (l?.type === 'produit' && l.recup === undefined) l = { ...l, recup: recupDefaut(l, bySlug.get(l.produit)) };
    if (l?.type === 'produit' && l.detail && (!l.liste || l.liste === 'compo')) {
      const d = itemsDepuisDetail(l, bySlug.get(l.produit));
      if (d) { const deja = new Set((l.items || []).map(x => normC(x.nom))); const items = [...(l.items || []), ...d.items.filter(x => !deja.has(normC(x.nom)))]; l = { ...l, liste: 'compo', items, detail: d.detail }; if (l.qteAuto || !l.qtePrepa) l = { ...l, qtePrepa: qteAuto(l), qteAuto: true }; }
    }
    if (l?.type !== 'produit' || l.liste) return l;
    const liste = listeDe(l.produit, l.designation); if (!liste) return l;
    const items = (l.items || []).length ? l.items : liste === 'nappes' ? itemsNappe(l.designation, l.qteDevis) : [];
    return { ...l, liste, items, ...(liste === 'nappes' && !l.qtePrepa ? { qtePrepa: qteAuto({ liste, items }), qteAuto: true } : {}) };
  });
}
/* menus déroulants des formules (Jean-Luc, 2026-11-27 : « entrée, plat, dessert » = une liste pour les entrées, une pour les plats, une pour les desserts) :
   pour chaque fiche à choix, les groupes (sans « Vos ») et leurs options, même si le client n'a encore rien choisi */
const nomGroupe = g => s(String(g.titre || '').replace(/^vos\s+/i, ''), 60).replace(/^./, c => c.toUpperCase());
function choixProduit(p) {
  return (p?.groupes || []).filter(g => (g.options || []).length && !/dur[ée]e|heure/i.test(g.titre || g.id || '')).map(g => ({ groupe: nomGroupe(g), options: g.options.map(o => s(o.label, 120)).filter(Boolean) })).filter(g => g.options.length);
}
function choixProduits(lignes = [], bySlug = new Map()) {
  const out = {};
  for (const l of lignes) { if (!l?.produit || out[l.produit]) continue; const g = choixProduit(bySlug.get(l.produit)); if (g.length) out[l.produit] = g; }
  return out;
}
/* listes proposées dans les menus déroulants : softs (La cave de Magnolia : sodas, jus, eaux) et matériel (Indispensables, Mobilier à la location) */
function listesPrepa(produits = []) {
  const nom = p => String(p.titre || '').replace(/\*\*/g, '').trim();
  const uniq = l => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const softs = uniq(produits.filter(p => p && !p.fusionneDans && p.rubrique === 'boissons' && ['sodas', 'jus', 'eaux'].includes(p.rangement)).map(nom));
  const HORS_MAT = /chauffeur|photo ?booth|d[ée]coration|tente|pack traiteur|^mat[ée]riel traiteur$/i;
  const materiel = uniq(produits.filter(p => p && !p.fusionneDans && (p.rubrique === 'indispensables' || p.rubrique === 'mobilier-a-la-location' || (p.autresRubriques || []).includes('mobilier-a-la-location'))).map(nom).filter(n => !HORS_MAT.test(n)));
  const tailles = uniq(produits.filter(p => p && /nappe|nappage/i.test(p.titre || '')).map(p => (/(\d+\s*[×x]\s*\d+\s*cm|[ØO]\s*\d+\s*cm)/i.exec(p.titre || '') || [])[1]).filter(Boolean).map(x => x.replace(/\s*[×x]\s*/, ' × ').replace(/\s+cm/, ' cm')));
  return { softs, materiel, nappes: tailles.length ? tailles : ['170 × 250 cm'], nappesCouleurs: NAPPES_COULEURS, nappesTypes: NAPPES_TYPES };
}
/* accompagnement à rajouter sur une ligne (Jean-Luc, 2026-11-28 : coq au vin sans accompagnement) : accompagnements de la même spécialité,
   puis ceux de la carte Magnolia et tous les autres « à l'unité » */
const ACC_G = 'Accompagnement à rajouter';
const ACC_CARTE = ['Pommes de terre grenaille rôties', 'Gratin dauphinois', 'Purée maison', 'Écrasé de pommes de terre', 'Haricots verts', 'Carottes glacées', 'Champignons poêlés', 'Légumes rôtis', 'Légumes de saison', 'Fondue de poireaux', 'Riz basmati', 'Riz pilaf', 'Risotto aux légumes', 'Tagliatelles fraîches', 'Jeunes pousses', 'Roquette, parmesan et tomates cerises'];
function accompsPour(lignes = [], produits = [], bySlug = new Map()) {
  const nom = p => String(p.titre || '').replace(/\*\*/g, '').trim();
  const acc = produits.filter(p => p && !p.fusionneDans && p.rangement === 'accompagnements');
  const tous = [...new Set([...ACC_CARTE, ...acc.map(nom)])].sort((a, b) => a.localeCompare(b, 'fr'));
  const par = {}, plats = [];
  for (const l of lignes) {
    const p = l?.produit && bySlug.get(l.produit); if (!p || plats.includes(l.produit) || p.rangement !== 'plats') continue;
    plats.push(l.produit);
    const memes = p.rubrique === 'carte-magnolia' ? ACC_CARTE : [...new Set(acc.filter(a => a.sous && a.sous === p.sous).map(nom))].sort((a, b) => a.localeCompare(b, 'fr'));
    if (memes.length) par[l.produit] = memes;
  }
  return { tous, par, plats };
}
/* « Quantité à préparer » remplie d'après les choix (Jean-Luc, 2026-11-27) : total par groupe, « 60 entrées · 30 plats · 30 desserts » ; même règle dans admin.js (pcQteAuto) */
const qteAuto = l => { if (l.liste === 'kit') return ''; const it = (l.items || []).filter(x => x.nom && +x.n > 0 && x.groupe !== ACC_G); if (!it.length) return ''; const g = new Map(); for (const x of it) { const k = x.groupe || ({ softs: 'softs', materiel: 'articles', nappes: 'nappes' })[l.liste] || 'pièces'; g.set(k, (g.get(k) || 0) + (+x.n)); } return [...g].map(([k, n]) => `${n} ${String(k).toLowerCase()}`).join(' · '); };
const nomItem = x => [x.nom, x.couleur && 'nappe ' + x.couleur.toLowerCase(), x.type && x.type.toLowerCase()].filter(Boolean).join(' · ');
const itemsTexte = l => (l.items || []).filter(x => x.nom).map(x => `${x.n !== '' && x.n != null ? x.n + ' × ' : ''}${nomItem(x)}`);

/* lignes « À préparer » reprises du devis : titres gardés comme intertitres ; livraison et personnel à part */
/* choix cochés par le client (ou le commercial) sur le devis (2026-12-18, server/choix-client.js) → éléments du bon :
   un choix « pour tous » = la quantité du devis ; plusieurs plats à se répartir (mode quantités) = nombre laissé à la cuisine */
function itemsDesChoix(f, l, p) {
  const out = [];
  for (const g of f.groupes) {
    const ids = f.choix[g.id] || [], gp = (p?.groupes || []).find(x => String(x.id) === g.id) || g;
    for (const id of ids) { const o = g.options.find(x => x.id === id); if (o) out.push({ groupe: nomGroupe(gp), nom: s(o.label, 120), n: gp.mode === 'quantites' && ids.length > 1 ? '' : (Number(l.qte) || '') }); }
  }
  return out;
}
function lignesDepuisDevis(devis, bySlug = new Map()) {
  const out = [];
  const fParI = new Map(require('./choix-client').formules(devis, bySlug).filter(f => Object.values(f.choix).some(x => x.length)).map(f => [f.i, f]));
  for (const [iL, l] of (devis?.lignes || []).entries()) {
    if (l.type === 'titre' && l.note) continue; /* observation pour le client : pas un intertitre de cuisine */
    if (l.type === 'titre') { if (s(l.designation)) out.push({ id: 'l' + rid6(), type: 'titre', designation: s(l.designation, 300) }); continue; }
    if (estLivraison(l) || estPersonnelL(l, bySlug)) continue;
    const p = bySlug.get(l.produit), designation = s(String(l.designation || p?.titre || '').replace(/\*\*/g, ''), 300);
    const liste0 = listeDe(l.produit, designation), items0 = fParI.has(iL) ? itemsDesChoix(fParI.get(iL), l, p) : liste0 === 'compo' || !liste0 ? compoDe(l, p) : liste0 === 'nappes' ? itemsNappe(designation, l.qte) : [];
    const lu = !items0.length && (liste0 === 'compo' || !liste0) ? itemsDepuisDetail({ detail: txt(l.detail, 600), qteDevis: Number(l.qte) || '' }, p) : null;
    /* menu adapté à une allergie ou un régime (2026-12-23) : l'élément retiré ne va jamais en cuisine, son remplaçant prend sa place, et la consigne est écrite dans la note */
    const adapt = RG.adaptationsDe(l), sansRetires = L => L.flatMap(x => { const r = RG.retraitDe(l, x.nom); return !r ? [x] : r.par ? [{ ...x, nom: s(r.par, 120) }] : []; });
    const liste = lu ? 'compo' : liste0, items = sansRetires(lu ? lu.items : items0);
    const noteAdapt = adapt.map(a => '⚠ MENU ADAPTÉ · ' + RG.phrase(a) + (a.incompatibles?.length ? ' ; ⛔ NE CONVIENT PAS : ' + a.incompatibles.join(', ') : '') + (a.aVerifier?.length ? ' ; à vérifier : ' + a.aVerifier.join(', ') : '')).join('\n');
    out.push({ id: 'l' + rid6(), type: 'produit', produit: s(l.produit, 160), designation, detail: lu ? lu.detail : items.length ? '' : txt(l.detail, 600), qteDevis: Number(l.qte) || '', unite: s(l.unite, 40), qtePrepa: qteAuto({ liste, items }), qteAuto: true, note: txt([noteAdapt, l.note].filter(Boolean).join('\n'), noteAdapt ? NOTE_MAX : 400), allergenes: [...(p?.allergenes || [])], liste: liste || (items.length || choixProduit(p).length ? 'compo' : ''), items, recup: recupDefaut({ produit: l.produit, designation, liste }, p) });
  }
  /* un intertitre sans produit en dessous ne sert à rien */
  return grouperLignes(out.filter((x, i) => x.type !== 'titre' || (out[i + 1] && out[i + 1].type !== 'titre')), bySlug);
}
/* régisseur au forfait d'un lieu (public/js/frais-lieu.js) : « Régisseur · Le Loft de Tito × 1 forfait » */
const REG_FORFAIT = /^r[ée]gisseur · .*forfait/i;
const avecRegisseur = b => (b?.personnelDevis || []).some(x => REG_FORFAIT.test(x));
const PRESENCE_REG = 'Arrive 1 heure avant le client et repart après le dernier invité';
const personnelDuDevis = (devis, bySlug = new Map()) => (devis?.lignes || []).filter(l => l.type !== 'titre' && !estLivraison(l) && estPersonnelL(l, bySlug)).map(l => `${String(l.designation || '').replace(/\*\*/g, '')}${l.qte ? ' × ' + String(l.qte).replace('.', ',') + (l.unite ? ' ' + nomUnite(l.qte, l.unite) : '') : ''}`.trim());

/* ⚠ bon incomplet / ✓ bon terminé (Jean-Luc, 2026-12-14) : ce qui manque encore sur un bon de commande enregistré.
   Personnel prévu au devis sans personne inscrite, pas de régisseur (événementiel), horaire de livraison, produit sans quantité à préparer
   ou formule dont les choix ne sont pas faits. Liste vide = bon terminé (vert). */
function manquesBon(b, { plateaux = false, bySlug = new Map() } = {}) {
  if (!b) return ['Bon de commande pas encore rempli'];
  const m = [];
  if (!plateaux && !(b.regisseurs || []).some(p => p?.nom)) m.push('Aucun régisseur');
  if ((b.personnelDevis || []).some(x => !REG_FORFAIT.test(x)) && !(b.personnel || []).some(p => p?.nom)) m.push('Personnel prévu au devis, mais personne d’inscrit (' + b.personnelDevis.filter(x => !REG_FORFAIT.test(x)).slice(0, 3).join(' · ') + ')');
  if (!String(b.horaires?.livraison || '').trim()) m.push('Horaire de livraison');
  const L = (b.lignes || []).filter(l => l && l.type === 'produit');
  if (!L.length) m.push('Aucun produit à préparer');
  for (const l of L) {
    const nom = String(l.designation || 'un produit').replace(/\*\*/g, '').slice(0, 60);
    if (!String(l.qtePrepa || '').trim() && (l.qteDevis === '' || l.qteDevis == null)) m.push('Quantité à préparer : ' + nom);
    else if (l.liste === 'compo' && !(l.items || []).some(i => i?.nom) && choixProduit(bySlug.get(l.produit)).length) m.push('Choix à faire : ' + nom);
  }
  return m.slice(0, 12);
}

/* produits proposés dans « Ajouter un produit du catalogue » (sans personnel, livraison ni lieux) */
function catalogueAjout(produits = [], rubriques = []) {
  const nomR = new Map((rubriques || []).map(r => [r.slug, r.nom]));
  return produits.filter(p => p && p.slug && !p.fusionneDans && p.titre && p.rubrique !== RUB_PERSONNEL && p.rubrique !== 'lieux')
    .map(p => ({ s: p.slug, t: String(p.titre).replace(/\*\*/g, '').trim(), r: nomR.get(p.rubrique) || '' }))
    .sort((a, b) => a.t.localeCompare(b.t, 'fr'));
}
/* bon pré-rempli (rien n'est enregistré) */
function bonDepuis({ devis, client = null, demande = null, facture = null, bySlug = new Map(), entreprise = null }) {
  const e0 = devis.evenement || {}, eo = demande?.evenement || {};
  /* adresse absente du devis : celle de l'opportunité, avant celle de la fiche client (Jean-Luc, 2026-12-30) */
  const e = !e0.adresse && eo.adresse && !e0.lieu && (!e0.cp || !eo.cp || e0.cp === eo.cp) ? { ...e0, adresse: eo.adresse, cp: e0.cp || eo.cp || '', ville: e0.ville || eo.ville || '' } : e0;
  const a = client ? LC.adresseLivraison(client) : {}, liv = client?.livraison || {};
  const memeVille = !e.cp || !a.cp || a.cp === e.cp;
  const lignes = lignesDepuisDevis(devis, bySlug);
  return {
    id: devis.id, devisId: devis.id, devisNumero: devis.numero || '', factureNumero: facture?.numero || '',
    client: {
      nom: nomPropre(client?.nom || devis.clientNom || demande?.contact?.nom || ''),
      societe: s(entreprise?.nom || client?.societe || demande?.contact?.societe || ''),
      tel: s(client?.tel || demande?.contact?.tel || '', 40),
      email: s(client?.email || demande?.contact?.email || '', 160),
    },
    evenement: {
      type: s(e.type || demande?.evenement?.type || '', 60), date: /^\d{4}-\d\d-\d\d$/.test(e.date || '') ? e.date : (demande?.evenement?.date || ''),
      invites: e.invites || demande?.evenement?.invites || '', lieu: s(e.lieu || '', 160),
      adresse: s(e.adresse || (memeVille ? a.adresse : '') || '', 300), cp: s(e.cp || a.cp || '', 5), ville: s(e.ville || a.ville || '', 80),
    },
    acces: txt(e.livreurs || LC.infosLivreurs(liv), 800),
    contactSurPlace: s([liv.contact, liv.contactTel].filter(Boolean).join(' · '), 160),
    allergies: txt([...new Set((devis.lignes || []).flatMap(l => RG.adaptationsDe(l)).filter(a => a.texte).map(a => `${RG.partielle(a) ? a.pour + ' personne' + (a.pour > 1 ? 's' : '') : 'Tous les invités'} : ${a.texte}`))].join('\n'), 800), /* besoins notés par Barbara sur le devis */
    horaires: { depart: '', livraison: s(e.horaire || a.horaire || '', 60), debut: '', fin: '', reprise: '' },
    regisseurs: [], livreurs: [], personnel: [],
    recuperation: { date: /^\d{4}-\d\d-\d\d$/.test(e.date || '') ? e.date : '', heure: '', lieu: '' }, recuperateurs: [],
    personnelDevis: personnelDuDevis(devis, bySlug),
    lignes, remarques: '',
    allergenesProduits: allergenesDe(lignes, bySlug),
    nouveau: true,
  };
}

const personnes = l => (Array.isArray(l) ? l : []).slice(0, 40).map(p => ({ nom: nomPropre(s(p?.nom, 80)), tel: s(p?.tel, 30), email: s(p?.email, 160) })).filter(p => p.nom);

/* ce que l'écran envoie, nettoyé ; les envois, le lien et la création sont gardés de la version précédente */
function nettoyer(b = {}, avant = {}, bySlug = new Map()) {
  const c = b.client || {}, e = b.evenement || {}, h = b.horaires || {};
  const lignes = (Array.isArray(b.lignes) ? b.lignes : []).slice(0, 400).map(l => l?.type === 'titre'
    ? { id: s(l.id, 20) || 'l' + rid6(), type: 'titre', designation: s(l.designation, 300) }
    : { id: s(l?.id, 20) || 'l' + rid6(), type: 'produit', produit: s(l?.produit, 160), designation: s(l?.designation, 300), detail: txt(l?.detail, 600), qteDevis: l?.qteDevis === '' || l?.qteDevis == null ? '' : Math.max(0, Math.min(1e6, +String(l.qteDevis).replace(',', '.') || 0)), unite: s(l?.unite, 40), qtePrepa: s(l?.qtePrepa, 160), qteAuto: !!l?.qteAuto, recup: !!l?.recup, ...DEF.garder(l), ...PM.nettePlateauxBon(l?.plateauxBon), note: txt(l?.note, /MENU ADAPTÉ/.test(l?.note || '') ? NOTE_MAX : 400), allergenes: (Array.isArray(l?.allergenes) ? l.allergenes : bySlug.get(l?.produit)?.allergenes || []).slice(0, 14).map(x => s(x, 30)), liste: LISTES[l?.liste] ? l.liste : '', ...(l?.liste === 'kit' ? { kitId: s(l?.kitId, 60) } : {}), items: (Array.isArray(l?.items) ? l.items : []).slice(0, 80).map(x => ({ groupe: s(x?.groupe, 60), nom: s(x?.nom, 120), ...(l?.liste === 'nappes' ? { couleur: s(x?.couleur, 40), type: s(x?.type, 40) } : {}), n: x?.n === '' || x?.n == null ? '' : Math.max(0, Math.min(1e6, Math.round((+String(x.n).replace(',', '.') || 0) * 100) / 100)) })).filter(x => x.nom) })
    .filter(l => l.designation || l.type === 'produit' && (l.qtePrepa || l.note));
  return {
    id: avant.id || s(b.devisId, 60), devisId: avant.devisId || s(b.devisId, 60), devisNumero: s(b.devisNumero ?? avant.devisNumero, 40), factureNumero: s(b.factureNumero ?? avant.factureNumero, 40),
    client: { nom: nomPropre(s(c.nom, 120)), societe: s(c.societe, 120), tel: s(c.tel, 40), email: s(c.email, 160) },
    evenement: { type: s(e.type, 60), date: /^\d{4}-\d\d-\d\d$/.test(e.date || '') ? e.date : '', invites: Math.max(0, Math.min(100000, parseInt(e.invites, 10) || 0)) || '', lieu: s(e.lieu, 160), adresse: s(e.adresse, 300), cp: s(e.cp, 5).replace(/\D/g, ''), ville: s(e.ville, 80) },
    acces: txt(b.acces, 800), contactSurPlace: s(b.contactSurPlace, 160), allergies: txt(b.allergies, 800),
    horaires: Object.fromEntries(HORAIRES.map(([k]) => [k, s(k === 'reprise' ? h.reprise || b.recuperation?.heure : h[k], 60)])),
    regisseurs: personnes(b.regisseurs), livreurs: personnes(b.livreurs), personnel: personnes(b.personnel),
    recuperation: { date: /^\d{4}-\d\d-\d\d$/.test(b.recuperation?.date || '') ? b.recuperation.date : '', heure: s(h.reprise || b.recuperation?.heure, 30), lieu: s(b.recuperation?.lieu, 300) }, recuperateurs: personnes(b.recuperateurs),
    personnelDevis: (Array.isArray(b.personnelDevis) ? b.personnelDevis : avant.personnelDevis || []).slice(0, 20).map(x => s(x, 200)).filter(Boolean),
    lignes, remarques: txt(b.remarques, 3000),
    allergenesProduits: allergenesDe(lignes, bySlug).length ? allergenesDe(lignes, bySlug) : [...new Set(lignes.flatMap(l => l.allergenes || []))].sort((x, y) => x.localeCompare(y, 'fr')),
    token: avant.token || '', envois: avant.envois || [],
    creeLe: avant.creeLe || new Date().toISOString(), creePar: avant.creePar || '',
  };
}

const dateLongue = d => { if (!d) return ''; const x = new Date(String(d).length === 10 ? d + 'T12:00:00Z' : d); return isNaN(x) ? '' : x.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }); };
/* reprise du matériel : jour + heure (Jean-Luc, 2026-11-27 : la reprise peut avoir lieu le lendemain) ; même information que le bon de récupération */
const jourReprise = d => { const x = new Date(d + 'T12:00:00Z'); return isNaN(x) ? '' : x.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }); };
function horairesVus(b) {
  const h = { ...(b.horaires || {}) }, r = b.recuperation || {}, ev = b.evenement?.date || '';
  const heure = h.reprise || r.heure || '';
  const autreJour = r.date && r.date !== ev;
  h.reprise = autreJour ? [jourReprise(r.date), heure].filter(Boolean).join(' · ') : heure;
  return h;
}
const dateCourte = d => { if (!d) return ''; const x = new Date(String(d).length === 10 ? d + 'T12:00:00Z' : d); return isNaN(x) ? '' : x.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }); };
const nl = t => esc(t).replace(/\n/g, '<br>');
const lieuTexte = b => [b.evenement.lieu, b.evenement.adresse, [b.evenement.cp, b.evenement.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const titreBon = b => `Bon de préparation · ${b.client.nom || 'client'}${b.evenement.date ? ' · ' + dateCourte(b.evenement.date) : ''}`;

/* détail sous le produit dans le bon : groupés par « Entrées », « Plats »… */
function itemsDoc(l) {
  const it = (l.items || []).filter(x => x.nom); if (!it.length) return '';
  const g = new Map(); for (const x of it) { const k = x.groupe || (LISTES[l.liste] && l.liste !== 'compo' ? LISTES[l.liste] : ''); if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
  return `<div class="it">${[...g].map(([k, l2]) => `<div>${k ? `<em>${esc(k)}${l2.length > 1 && l2.every(x => x.n !== '') ? ` · ${l2.reduce((t, x) => t + (+x.n || 0), 0)} au total` : ''}</em>` : ''}<ul>${l2.map(x => `<li><span class="cb" role="checkbox" aria-checked="false" tabindex="0" aria-label="Préparé"></span><b>${x.n !== '' && x.n != null ? esc(String(x.n).replace('.', ',')) : '…'}</b> ${esc(nomItem(x))}</li>`).join('')}</ul></div>`).join('')}</div>`;
}

/* plateaux composés un par un (Jean-Luc, 2026-11-30) : une ligne par plateau sur le bon ; en dessous, les totaux par plat
   pour la cuisine (« Jardin de Canton : 4 plateaux · entrée : 2 × nems, 2 × raviolis … »), dès que 2 lignes du même produit ont des choix */
function totauxDoc(prod) {
  const P = new Map();
  for (const l of prod) {
    const it = (l.items || []).filter(x => x.nom && +x.n > 0);
    if (!l.produit || !it.length) continue;
    if (!P.has(l.produit)) P.set(l.produit, { nom: l.designation, n: 0, lignes: 0, g: new Map() });
    const e = P.get(l.produit); e.lignes++; e.n += +l.qteDevis || 1;
    for (const x of it) { const k = x.groupe || ''; if (!e.g.has(k)) e.g.set(k, new Map()); const m = e.g.get(k); m.set(x.nom, (m.get(x.nom) || 0) + (+x.n)); }
  }
  const L = [...P.values()].filter(e => e.lignes > 1);
  if (!L.length) return '';
  return `<div class="rq tot"><h3>Totaux pour la cuisine</h3>${L.map(e => `<p><b>${esc(e.nom)}</b> : ${e.n} plateaux</p><ul>${[...e.g].map(([k, m]) => `<li>${k ? `<em>${esc(k)}</em> : ` : ''}${[...m].map(([nm, q]) => `${q} × ${esc(nm)}`).join(', ')}</li>`).join('')}</ul>`).join('')}</div>`;
}

/* « Caution à récupérer » (Jean-Luc, 2026-12-08) : Oui / Non par commande, montant (centimes) et note facultatifs */
function cautionNette(c = {}) {
  const oui = c.oui === true || c.oui === 'oui' || c.oui === '1' || c.oui === 1;
  const m = Math.round((+String(c.montant ?? '').replace(',', '.').replace(/[^\d.]/g, '') || 0) * 100);
  const montantCents = c.montantCents != null && c.montant == null ? Math.max(0, Math.round(+c.montantCents || 0)) : m;
  return { oui, montantCents: oui ? Math.min(montantCents, 100000000) : 0, note: oui ? s(c.note, 300) : '' };
}
const eurosC = c => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0 });
/* encadré du bon de commande et du bon de livraison : le livreur ne repart pas sans la caution */
/* emplacement à remplir à la main (Jean-Luc, 2026-12-09) : caution récupérée, montant, mode */
const CAU_REMPLIR = `<div class="cau-r"><span><span class="cb" role="checkbox" aria-checked="false" tabindex="0" aria-label="Caution récupérée : non"></span> Non</span><span><span class="cb" role="checkbox" aria-checked="false" tabindex="0" aria-label="Caution récupérée : oui"></span> Oui</span><span>Montant récupéré : <i class="pt cau-pt"></i> euros</span><span>Mode : chèque · espèces · carte <i class="pt cau-pt2"></i></span></div>`;
function cautionDoc(c) {
  if (!c?.oui) return `<div class="cau cau0"><div class="cau-t"><p class="cau-h0">🔐 CAUTION RÉCUPÉRÉE AUPRÈS DU CLIENT ?</p>${CAU_REMPLIR}</div></div>`;
  return `<div class="cau"><div class="cau-i">🔐</div><div class="cau-t"><p class="cau-h">CAUTION À RÉCUPÉRER : <b>OUI</b>${c.montantCents ? ` <span class="cau-m">${esc(eurosC(c.montantCents))}</span>` : ''}</p>${c.note ? `<p class="cau-n">${nl(c.note)}</p>` : ''}<p class="cau-s">Le livreur récupère la caution auprès du client à la livraison et la rapporte au laboratoire.</p>${CAU_REMPLIR}</div><div class="cau-ok"><span class="cb cbp" role="checkbox" aria-checked="false" tabindex="0" aria-label="Caution récupérée"></span><small>Caution récupérée</small></div></div>`;
}

/* allergènes de la commande, avec ceux des plateaux mis en remplacement ; ceux d'un plateau retiré restent (prudence) */
const allergenesBon = b => { const plus = [...(b.metro?.parLigne?.values() || [])].flat().flatMap(x => x.allergenes || []), L = b.allergenesProduits || []; return plus.some(a => !L.includes(a)) ? [...new Set([...L, ...plus])].sort((x, y) => x.localeCompare(y, 'fr')) : L; };
/* observations écrites sur le devis (« Les verrines ne sont pas à inclure… ») : la cuisine doit les voir ; pas les phrases automatiques */
const consignesDevis = d => (d?.lignes || []).filter(l => l?.type === 'titre' && l.note && !l.livraisonAVenir && l.designation && !/frais de livraison|ce devis|votre devis|photos? /i.test(l.designation)).map(l => DEF.sansPrix(s(l.designation, 600))).filter(Boolean);

/* le bon en A4 (aperçu, impression, PDF, lien envoyé à la cuisine) — sans aucun prix */
/* liv = bon de livraison (Jean-Luc, 2026-11-28) : les produits livrés au client (sans les packs internes), à faire signer à la livraison */
function documentHtml(b, { R = {}, retour = '', maintenant = new Date(), par = '', recup = false, liv = false, bySlug = new Map() } = {}) {
  if (recup) liv = false;
  if (!recup) b = { ...b, lignes: grouperLignes(b.lignes || [], bySlug) };
  /* plateaux de chaque produit (calculés avant le rangement par thème), consignes écrites sur le devis */
  const PL = b.metro?.parLigne || new Map(), plDe = l => PL.get(l) || [];
  const nbPl = [...PL.values()].flat().reduce((t, x) => t + (x.n || 0), 0);
  /* quantité jamais vide (Jean-Luc, 2026-12-09) : tapée à la main > choix du client > quantité du devis */
  const qPrep = l => l.qtePrepa ? esc(l.qtePrepa).split(' · ').join('<br>') : esc(qteTexte(l)) || '—';
  b = { ...b, allergenesProduits: allergenesBon(b) };
  const alHaut = new Set(b.allergenesProduits || []), alEnPlus = l => (l.allergenes || []).filter(a => !alHaut.has(a));
  const E = R.entreprise || {};
  const nomM = E.raisonSociale || 'Magnolia Traiteur';
  const v = x => x ? esc(x) : '<span class="pt"></span>';
  const equipe = (k, lab) => `<div class="eq"><h4>${esc(lab)}</h4>${(b[k] || []).length ? `<ul>${b[k].map(p => `<li><b>${esc(p.nom)}</b>${p.tel ? ` <span>${esc(p.tel)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="vide">—</p>'}${k === 'personnel' && b.personnelDevis.length ? `<p class="pd">Prévu au devis : ${esc(b.personnelDevis.join(' · '))}</p>` : ''}${k === 'regisseurs' && avecRegisseur(b) ? `<p class="pd">${esc(PRESENCE_REG)}</p>` : ''}</div>`;
  /* bon de récupération (Jean-Luc, 2026-11-27) : seulement les lignes cochées « À récupérer », pour que le livreur n'oublie rien à la reprise */
  const lignesDoc = recup ? b.lignes.filter(l => l.type !== 'titre' && l.recup) : liv ? b.lignes.filter(l => l.liste !== 'kit') : b.lignes;
  const prod = lignesDoc.filter(l => l.type !== 'titre');
  const detail = l => l.detailBon ?? l.detail; /* sans le texte déjà dans la définition, sans prix */
  const defRangs = l => !l.defImp || recup ? '' : l.definition ? DEF.rangs(l.definition, liv ? '' : l.defSource, l.designation) : liv ? '' : '<tr class="dfr"><td colspan="3"><div class="dfm">⚠ Contenu du pack à compléter : il n’est écrit ni sur le devis ni sur sa fiche.</div></td></tr>';
  /* une ligne par plateau : carré, nom, quantité à droite, observation dessous (Jean-Luc, 2026-12-30, présentation d'Erplain) */
  const carre = (k, t) => `<span class="cb cbd" data-k="${esc(k)}" role="checkbox" aria-checked="false" tabindex="0" aria-label="${liv ? 'Livré' : 'Préparé'} : ${esc(t)}"></span>`;
  const plRangs = l => recup ? '' : plDe(l).filter(x => !liv || x.n !== 0).map(x => x.off ? `<tr class="plr pl0"><td class="no"></td><td class="nm"><s>${esc(x.nom)}</s> <i>retiré de la commande</i></td><td class="q">0</td></tr>` : `<tr class="plr${x.n === 0 ? ' pl0' : ''}"><td class="no"></td><td class="nm"><div class="nmt">${carre('plateau ' + l.id + ' ' + x.id + (x.repId ? ' ' + x.repId : ''), x.nom)}<span>${esc(x.nom)}${x.pieces ? ` <i>× ${String(x.pieces).replace('.', ',')}</i>` : ''}${x.compris ? ' <i>(compris dans les plateaux déjà comptés plus haut)</i>' : ''}${x.remplace && !liv ? ` <i>remplace ${esc(x.remplace)}</i>` : ''}</span></div>${x.alInconnus && !liv ? '<small class="al">⚠ Allergènes de ce plateau non renseignés : à vérifier.</small>' : ''}${x.obs && !liv ? `<p class="obs">➜ ${esc(x.obs)}</p>` : ''}</td><td class="q">${x.n ?? '<span class="pt" style="width:12mm"></span>'}</td></tr>`).join('');
  const alerteL = l => recup || liv ? '' : l.formuleAChoisir ? '<small class="al">⚠ Plateaux non calculés : choisir la formule de ce cocktail sur le bon de commande.</small>' : l.formuleAVerifier && plDe(l).length ? '<small class="al">⚠ Formule trouvée d’après le nom : à vérifier.</small>' : '';
  const animL = l => { const f = (b.metro?.formules || []).find(x => x.produit === PM.cleFormule(l)), A = f ? [...(f.animationsSalees || []), ...(f.animations || [])] : []; return A.length && !recup ? `<small>Animations de la formule : ${A.map(esc).join(' · ')}</small>` : ''; };
  const ligneDoc = l => { const pls = recup ? [] : plDe(l);
    return `<tr class="pr${pls.length || l.defImp ? ' av' : ''}"><td class="no">${++n}</td><td class="nm"><div class="nmt"><span class="cb cbp" role="checkbox" aria-checked="false" tabindex="0" aria-label="${recup ? 'Récupéré' : liv ? 'Livré' : 'Préparé'} : ${esc(l.designation)}"></span><b>${esc(l.designation)}</b></div>${detail(l) ? `<small>${nl(detail(l))}</small>` : ''}${itemsDoc(l)}${animL(l)}${alerteL(l)}${!recup && alEnPlus(l).length ? `<small class="al">⚠ ${esc(alEnPlus(l).join(', '))}</small>` : ''}${l.note && !liv ? `<p class="obs">➜ ${nl(l.note)}</p>` : ''}</td><td class="q">${pls.length ? esc(qteTexte(l)) : liv ? esc(qteTexte(l)) || '—' : qPrep(l)}</td></tr>${plRangs(l)}${defRangs(l)}`; };
  let n = 0;
  const rows = lignesDoc.map(l => l.type === 'titre' ? `<tr class="ti${l.theme ? ' th' : ''}"><td colspan="3">${esc(l.designation)}</td></tr>` : ligneDoc(l)).join('');
  const HV = horairesVus(b), hor = HORAIRES.filter(([k]) => HV[k] && (!recup || ['fin', 'reprise'].includes(k)));
  const roles = recup ? [ROLE_RECUP] : liv ? ROLES.filter(([k]) => k === 'livreurs') : ROLES;
  const RI = recupInfos(b);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>${recup ? 'Bon de récupération · ' + esc(b.client.nom || '') : liv ? 'Bon de livraison · ' + esc(b.client.nom || '') : esc(titreBon(b))}</title>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600&display=swap" rel="stylesheet">
<style>
@page { size: A4 portrait; margin: 11mm 10mm 12mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; background: #e9e4d8; font-family: Jost, 'Helvetica Neue', Arial, sans-serif; color: #1d2a24; font-size: 9.4pt; line-height: 1.35; }
.barre { position: sticky; top: 0; z-index: 5; display: flex; gap: 10px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 10px 16px; background: #1d3b2f; color: #f4efe3; font-size: 14px; }
.barre button, .barre a { font: 600 15px Jost, sans-serif; border: 0; border-radius: 999px; padding: 10px 20px; cursor: pointer; background: #c9a56b; color: #1d3b2f; text-decoration: none; }
.barre .g { background: transparent; color: #f4efe3; border: 1px solid rgba(244,239,227,.5); }
.pg { width: 210mm; min-height: 297mm; padding: 11mm 10mm 12mm; margin: 14px auto; background: #fff; box-shadow: 0 4px 22px rgba(0,0,0,.16); }
header { display: flex; align-items: center; gap: 4mm; border-bottom: .6mm solid #b08a4f; padding-bottom: 2.6mm; margin-bottom: 3.4mm; }
.logo img { height: 14mm; width: auto; max-width: 30mm; object-fit: contain; display: block; }
.tx { flex: 1; min-width: 0; }
h1 { font-size: 15pt; letter-spacing: .04em; margin: 0; color: #1d3b2f; font-weight: 600; line-height: 1.1; }
.st { margin: 1mm 0 0; font-size: 10pt; color: #5b4a2e; }
.rf { display: flex; flex-direction: column; text-align: right; font-size: 7.6pt; color: #6b6f68; gap: .6mm; white-space: nowrap; }
.rf b { color: #1d3b2f; font-size: 9pt; }
.blocs { display: grid; grid-template-columns: 1.1fr 1fr; gap: 3mm; margin-bottom: 3mm; }
.bl { border: .3mm solid #d9cfbb; border-radius: 2mm; padding: 2.2mm 3mm; background: #fbf8f1; break-inside: avoid; }
.bl h3 { margin: 0 0 1.4mm; font-size: 7.4pt; text-transform: uppercase; letter-spacing: .08em; color: #b08a4f; }
.bl p { margin: 0 0 .9mm; }
.bl p.l { display: grid; grid-template-columns: 25mm 1fr; }
.bl i { font-style: normal; color: #7a7d75; }
.bl .big { font-size: 11pt; font-weight: 600; color: #1d3b2f; }
.date { font-size: 11pt; font-weight: 600; color: #1d3b2f; }
.date::first-letter { text-transform: uppercase; }
.alerte { border: .5mm solid #b4412f; background: #fdf1ee; border-radius: 2mm; padding: 2mm 3mm; margin-bottom: 3mm; break-inside: avoid; }
.alerte b { color: #b4412f; }
/* encadré allergènes plus compact (Jean-Luc, 2026-12-09) : plus de marges de paragraphe en haut et en bas */
.alerte { padding: 1.2mm 3mm; margin-bottom: 2.4mm; font-size: 9pt; }
.alerte p { margin: 0; }
.alerte p + p { margin-top: .6mm; }
.hor { display: grid; grid-template-columns: repeat(${Math.max(1, hor.length)}, 1fr); gap: 2mm; margin-bottom: 3mm; }
.hor div { border: .3mm solid #b08a4f; border-radius: 2mm; padding: 1.6mm 2.4mm; text-align: center; break-inside: avoid; }
.hor small { display: block; font-size: 7pt; text-transform: uppercase; letter-spacing: .06em; color: #7a7d75; }
.hor b { font-size: 11.4pt; color: #1d3b2f; }
.equipe { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2mm; margin-bottom: 3.4mm; }
.eq { border: .3mm solid #d9cfbb; border-radius: 2mm; padding: 1.8mm 2.6mm; break-inside: avoid; }
.eq h4 { margin: 0 0 1mm; font-size: 7.4pt; text-transform: uppercase; letter-spacing: .06em; color: #b08a4f; }
.eq ul { margin: 0; padding: 0; list-style: none; }
.eq li { margin: 0 0 .6mm; } .eq li span { color: #6b6f68; font-size: 8.4pt; }
.eq .vide { margin: 0; color: #aaa; }
.eq .pd { margin: 1mm 0 0; font-size: 7.6pt; color: #8a7a5c; }
h2 { font-size: 11.4pt; color: #fff; background: #1d3b2f; margin: 0; padding: 1.6mm 3mm; border-radius: 2mm 2mm 0 0; letter-spacing: .04em; font-weight: 600; display: flex; justify-content: space-between; }
h2 span { font-weight: 400; font-size: 8.6pt; opacity: .85; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
thead { display: table-header-group; }
th { background: #efe8d8; color: #1d3b2f; font-weight: 600; font-size: 7.6pt; text-align: left; padding: 1.4mm 1.8mm; text-transform: uppercase; letter-spacing: .04em; }
td { border: .25mm solid #cfc6b3; padding: 1.6mm 1.8mm; vertical-align: top; }
tr { break-inside: avoid; }
tr.ti.th td { background: #e4dac3; color: #1d3b2f; font-size: 9pt; letter-spacing: .08em; border-top: .6mm solid #b08a4f; }
tr.ti td { background: #f6f1e5; font-weight: 600; color: #5b4a2e; text-transform: uppercase; letter-spacing: .05em; font-size: 8pt; }
.no { width: 7mm; text-align: center; color: #888; }
.nm b { font-weight: 600; font-size: 9.6pt; }
/* une case devant CHAQUE produit (Jean-Luc, 2026-11-27 : « tous les produits doivent avoir un carré ») */
.nmt { display: flex; align-items: flex-start; gap: 2mm; }
.cbp { width: 5.2mm !important; height: 5.2mm !important; border-width: .55mm !important; margin-top: -.2mm; }
.cbp.on::after { font-size: 4.6mm !important; }
.nm small { display: block; color: #5d5f58; font-size: 8pt; margin-top: .6mm; }
.nm small.al { color: #b4412f; }
.nt .rem { color: #8a5a1f; font-size: 8.2pt; }
.it { display: flex; flex-wrap: wrap; gap: 1mm 6mm; margin-top: 1mm; }
.it em { display: block; font-style: normal; font-size: 7.4pt; text-transform: uppercase; letter-spacing: .05em; color: #b08a4f; }
.it ul { margin: .4mm 0 0; padding: 0; list-style: none; font-size: 8.8pt; }
.it li { display: flex; align-items: center; gap: 1.6mm; margin: .3mm 0; }
.it li b { display: inline-block; min-width: 6mm; color: #1d3b2f; }
/* une case par produit et par choix, cochée par la personne qui prépare (Jean-Luc, 2026-11-27) ; à l'écran elle se coche d'un clic */
.cb { flex: none; display: inline-block; width: 4.4mm; height: 4.4mm; border: .45mm solid #1d3b2f; border-radius: .8mm; background: #fff; cursor: pointer; position: relative; }
.cb.on::after { content: '✓'; position: absolute; inset: 0; display: grid; place-items: center; font-size: 3.4mm; line-height: 1; font-weight: 700; color: #1d3b2f; }
.ok.on::after { font-size: 4.6mm; }
.eq2 { grid-template-columns: 1fr !important; }
.hor .lr b { font-size: 10pt; }
.cb:focus-visible { outline: .5mm solid #b08a4f; outline-offset: .3mm; }
th.q, td.q { width: 26mm; } td.q { font-weight: 600; }
td.prep { background: #fffdf6; overflow-wrap: anywhere; hyphens: auto; }
th.nt, td.nt { width: 52mm; } td.nt { position: relative; font-size: 8.6pt; }
.ok { position: absolute; right: 1.8mm; top: 1.6mm; width: 5.4mm; height: 5.4mm; border: .5mm solid #1d3b2f; border-radius: 1mm; }
.rq { margin-top: 3.4mm; border: .3mm solid #d9cfbb; border-radius: 2mm; padding: 2.2mm 3mm; break-inside: avoid; }
.rq h3 { margin: 0 0 1mm; font-size: 7.4pt; text-transform: uppercase; letter-spacing: .08em; color: #b08a4f; }
.rq p { margin: 0; }
tr.pr td { background: #fbf8f1; } td.q, th.q { text-align: right; }
.plr td { padding-top: 1.3mm; padding-bottom: 1.3mm; } .plr .nm { padding-left: 9mm; font-size: 10pt; } .plr .nm i { font-style: normal; color: #7a7d75; font-size: 8.6pt; } .plr .q { font-size: 11pt; }
.pl0 .nm, .pl0 .q { color: #9a9c95; } .obs { margin: .8mm 0 0 7mm; font-size: 9.4pt; font-weight: 600; color: #9a3b1b; }
${DEF.CSS}
.cau { display: flex; align-items: center; gap: 3mm; border: .9mm solid #b4412f; background: #fff4e8; border-radius: 2.4mm; padding: 2.6mm 3.4mm; margin-bottom: 3mm; break-inside: avoid; }
.cau-i { font-size: 18pt; line-height: 1; }
.cau-t { flex: 1; min-width: 0; }
.cau p { margin: 0; }
.cau-h { font-size: 13pt; font-weight: 600; color: #b4412f; letter-spacing: .03em; }
.cau-h b { font-weight: 700; }
.cau-m { display: inline-block; margin-left: 2mm; padding: .4mm 2.4mm; border-radius: 999px; background: #b4412f; color: #fff; font-size: 12pt; }
.cau-n { margin-top: 1mm !important; font-size: 10pt; color: #1d2a24; font-weight: 500; }
.cau-s { margin-top: .8mm !important; font-size: 8pt; color: #6b5a40; }
.cau0 { border: .4mm dashed #b08a4f; background: #fbf8f1; padding: 2mm 3mm; }
.cau-h0 { font-size: 9.6pt; font-weight: 600; color: #5b4a2e; letter-spacing: .03em; }
.cau-r { display: flex; flex-wrap: wrap; align-items: center; gap: 2mm 6mm; margin-top: 1.6mm; font-size: 9.4pt; color: #1d2a24; }
.cau-r > span { display: inline-flex; align-items: center; gap: 1.6mm; }
.cau-r .cb { width: 5mm; height: 5mm; }
.cau-pt { width: 24mm !important; } .cau-pt2 { width: 22mm !important; }
.cau-ok { display: flex; flex-direction: column; align-items: center; gap: .8mm; text-align: center; font-size: 7.4pt; color: #6b5a40; }
.cau-ok .cbp { width: 7mm !important; height: 7mm !important; }
.sig { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; margin-top: 3.4mm; break-inside: avoid; }
.sig div { border: .3mm solid #b08a4f; border-radius: 2mm; padding: 1.8mm 3mm; height: 17mm; font-size: 8pt; color: #7a7d75; }
.sig b { display: block; color: #1d3b2f; font-size: 8.6pt; }
.pt { display: inline-block; width: 40mm; border-bottom: .25mm dotted #8a8a80; height: 3mm; vertical-align: -.4mm; }
footer { margin-top: 3mm; display: flex; justify-content: space-between; font-size: 7.2pt; color: #8a8d85; border-top: .2mm solid #e3dccb; padding-top: 1mm; }
body.pdf .pg { margin: 0; box-shadow: none; zoom: 1; min-height: 0; }
@media print { body { background: #fff; } .barre { display: none; } .pg { margin: 0; padding: 0; box-shadow: none; width: auto; min-height: 0; } }
@media screen and (max-width: 820px) { .pg { zoom: .46; } }
</style></head><body>
<div class="barre"><span>${recup ? 'Bon de récupération' : liv ? 'Bon de livraison' : 'Bon de préparation'} · ${prod.length} produit${prod.length > 1 ? 's' : ''} · sans prix</span><button type="button" data-pdf onclick="telechargerPdf(this)">⬇ Télécharger le PDF</button><button type="button" class="g" onclick="window.print()">🖨 Imprimer</button>${retour ? `<a class="g" href="${esc(retour)}">← Retour au back-office</a>` : ''}</div>
<section class="pg">
<header><div class="logo"><img src="${esc(E.logo || '/brand/monogramme.svg')}" alt=""></div><div class="tx"><h1>${recup ? 'BON DE RÉCUPÉRATION' : liv ? 'BON DE LIVRAISON' : 'BON DE PRÉPARATION DE COMMANDE'}</h1><p class="st">${esc(nomM)} · ${recup ? 'à l’attention du livreur : tout ce qu’il faut reprendre après l’événement' : liv ? 'produits livrés, à vérifier et signer à la réception' : 'à l’attention de la cuisine et du service préparation'}</p></div>
<div class="rf">${b.devisNumero ? `<b>Devis ${esc(b.devisNumero)}</b>` : ''}${b.factureNumero ? `<span>Facture ${esc(b.factureNumero)}</span>` : ''}<span>Édité le ${esc(dateCourte(maintenant))}${par ? ' par ' + esc(par) : ''}</span></div></header>
<div class="blocs">
<div class="bl"><h3>Client</h3><p class="big">${v(b.client.nom)}</p>${b.client.societe ? `<p class="l"><i>Société</i> ${esc(b.client.societe)}</p>` : ''}<p class="l"><i>Téléphone</i> ${v(b.client.tel)}</p>${b.contactSurPlace ? `<p class="l"><i>Contact sur place</i> ${esc(b.contactSurPlace)}</p>` : ''}</div>
<div class="bl"><h3>Événement</h3><p class="date">${b.evenement.date ? esc(dateLongue(b.evenement.date)) : v('')}</p><p class="l"><i>Type</i> ${v(b.evenement.type)}</p><p class="l"><i>Invités</i> ${b.evenement.invites ? `<b>${esc(b.evenement.invites)} personnes</b>` : v('')}</p><p class="l"><i>Lieu / livraison</i> <span>${v(lieuTexte(b))}</span></p>${b.acces ? `<p class="l"><i>Accès</i> <span>${nl(b.acces)}</span></p>` : ''}</div>
</div>
${!recup && b.especesCents ? `<div class="alerte"><p><b>💵 À ENCAISSER EN ESPÈCES À LA LIVRAISON : ${(b.especesCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}</b></p><p>Sans règlement remis à la livraison, la marchandise ne doit pas être livrée : appeler le commercial.${b.cautionCents ? ` Caution par empreinte de carte bancaire à prendre : ${(b.cautionCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}.` : b.sansCaution ? '' : ' Caution par empreinte de carte bancaire à prendre.'}</p></div>` : ''}
${!recup ? cautionDoc(b.cautionRecup) : ''}
${!recup && (b.allergies || b.allergenesProduits.length) ? `<div class="alerte">${b.allergies ? `<p><b>⚠ Allergies / régimes signalés :</b> ${nl(b.allergies)}</p>` : ''}${b.allergenesProduits.length ? `<p><b>Allergènes présents dans la commande :</b> ${esc(b.allergenesProduits.join(', '))}</p>` : ''}</div>` : ''}
${recup ? `<div class="hor" style="grid-template-columns:1fr 1fr 2fr"><div><small>Jour de la récupération</small><b>${esc(RI.quand)}</b></div><div><small>Heure</small><b>${RI.heure ? esc(RI.heure) : '<span class="pt"></span>'}</b></div><div class="lr"><small>Lieu de la récupération</small><b>${esc(RI.lieu)}</b></div></div>` : hor.length ? `<div class="hor">${hor.map(([k, lab]) => `<div><small>${esc(lab)}</small><b>${esc(HV[k])}</b></div>`).join('')}</div>` : ''}
<div class="equipe${recup || liv ? ' eq2' : ''}">${roles.map(([k, lab]) => equipe(k, lab)).join('')}</div>
${!recup && !liv && (b.consignes || []).length ? `<div class="alerte"><p><b>Observation du devis :</b> ${b.consignes.map(esc).join('<br>')}</p></div>` : ''}
<h2>${recup ? 'À RÉCUPÉRER' : liv ? 'LIVRÉ' : 'À PRÉPARER'} <span>${prod.length} produit${prod.length > 1 ? 's' : ''}${nbPl && !recup ? ` · ${nbPl} plateau${nbPl > 1 ? 'x' : ''}` : ''}${b.evenement.invites ? ' · ' + esc(b.evenement.invites) + ' invités' : ''}</span></h2>
<table><thead><tr><th class="no">N°</th><th>☐ Produit</th><th class="q">Quantité</th></tr></thead><tbody>${rows || `<tr><td colspan="3">${recup ? 'Rien à récupérer : cochez « À récupérer » sur les lignes du bon de préparation.' : 'Aucun produit.'}</td></tr>`}</tbody></table>
${!recup && !liv ? totauxDoc(prod) : ''}${b.remarques && !recup && !liv ? `<div class="rq"><h3>Remarque pour la préparation</h3><p>${nl(b.remarques)}</p></div>` : ''}
<div class="sig">${recup ? '<div><b>Récupéré par</b>Nom, date et heure</div><div><b>Contrôlé au retour au laboratoire par</b>Nom, date et heure</div>' : liv ? '<div><b>Livré par</b>Nom, date et heure</div><div><b>Reçu par le client</b>Nom, date, heure et signature</div>' : '<div><b>Préparé par</b>Nom, date et heure</div><div><b>Vérifié au départ par</b>Nom, date et heure</div>'}</div>
<footer><span>${liv ? `${esc(nomM)} · bon de livraison · sans prix` : `Document interne · ${esc(nomM)} · ne pas remettre au client`}</span><span>${esc(b.client.nom)}${b.evenement.date ? ' · ' + esc(dateCourte(b.evenement.date)) : ''}</span></footer>
</section>
<script>if (/[?&]imprimer=1/.test(location.search)) addEventListener('load', () => setTimeout(() => print(), 300));</script>
<script>
/* « Télécharger le PDF » (Jean-Luc, 2026-12-08) : un vrai fichier PDF A4 enregistré au clic, sans passer par l'impression ; ?pdf=1 le lance à l'ouverture.
   Les pages sont coupées entre deux lignes du tableau ou deux cadres, jamais au milieu. */
function charger(u) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = function () { ko(new Error('Chargement impossible : ' + u)); }; document.head.appendChild(s); }); }
async function versPdf(b0) {
  if (!window.html2canvas) await charger('/vendor/pdf/html2canvas.min.js');
  if (!window.jspdf) await charger('/vendor/pdf/jspdf.umd.min.js');
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  document.body.classList.add('pdf');
  var pg = document.querySelector('.pg');
  /* logo SVG : html2canvas le dessine mal → remplacé un instant par une image PNG dessinée par le navigateur */
  var remis = [];
  [].forEach.call(pg.querySelectorAll('img'), function (im) { if (!/[.]svg([?]|$)/i.test(im.currentSrc || im.src) || !im.naturalWidth) return; try { var w = im.getBoundingClientRect().width * 4, h = im.getBoundingClientRect().height * 4, cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(im, 0, 0, w, h); remis.push([im, im.src, im.style.width]); im.style.width = im.getBoundingClientRect().width + 'px'; im.src = cv.toDataURL('image/png'); } catch (e) {} });
  if (remis.length) await new Promise(function (r) { setTimeout(r, 60); });
  var r0 = pg.getBoundingClientRect();
  var coupes = [].map.call(pg.querySelectorAll('tr:not(.av), header, .blocs, .cau, .alerte, .hor, .equipe, h2, table, .rq, .sig, footer, .pm-g, .pm-b'), function (e) { return e.getBoundingClientRect().bottom - r0.top; }).concat([r0.height]).sort(function (a, b) { return a - b; });
  var sc = 2, c = await window.html2canvas(pg, { scale: sc, useCORS: true, backgroundColor: '#ffffff', logging: false });
  remis.forEach(function (x) { x[0].src = x[1]; x[0].style.width = x[2]; });
  var k = c.width / r0.width, hA4 = c.width * 297 / 210, marge = c.width * 10 / 210;
  var pied = pg.querySelector('footer'), finC = Math.min(c.height, pied ? (pied.getBoundingClientRect().bottom - r0.top) * k + marge : c.height);
  var pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true }), y = 0, n = 0;
  /* à peine plus long qu'une page (pied de page seul sur la 2e) : tout est réduit pour tenir sur une seule feuille */
  if (finC > hA4 && finC <= hA4 * 1.15) {
    var t1 = document.createElement('canvas'); t1.width = c.width; t1.height = Math.round(hA4); var x1 = t1.getContext('2d'); x1.fillStyle = '#fff'; x1.fillRect(0, 0, t1.width, t1.height);
    var f = hA4 / finC; x1.drawImage(c, 0, 0, c.width, finC, (c.width - c.width * f) / 2, 0, c.width * f, hA4);
    pdf.addImage(t1.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, 210, 297); y = finC;
  }
  while (y < finC - 4) {
    var dispo = n ? hA4 - 2 * marge : hA4, fin = Math.min(finC, y + dispo);
    if (fin < finC) { var best = 0; coupes.forEach(function (v) { v *= k; if (v > y + dispo * 0.4 && v <= y + dispo) best = v; }); if (best) fin = best; }
    var t = document.createElement('canvas'); t.width = c.width; t.height = Math.round(hA4); var x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height);
    x.drawImage(c, 0, y, c.width, fin - y, 0, n ? marge : 0, c.width, fin - y);
    if (n) pdf.addPage(); pdf.addImage(t.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, 210, 297);
    y = fin; n++; b0 && (b0.textContent = 'PDF : page ' + n + '…');
  }
  document.body.classList.remove('pdf');
  return pdf.output('blob');
}
async function telechargerPdf(b) {
  var t = b.textContent; b.disabled = true; b.textContent = 'Préparation du PDF…';
  try {
    var blob = await versPdf(b), nom = document.title.replace(/[^0-9A-Za-zÀ-ÿ' -]+/g, ' ').replace(/ +/g, ' ').trim() + '.pdf';
    var url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = nom;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 8000);
  } catch (e) { alert('Le PDF n’a pas pu être préparé : ' + e.message); }
  b.disabled = false; b.textContent = t;
}
if (/[?&]pdf=1/.test(location.search)) addEventListener('load', function () { setTimeout(function () { telechargerPdf(document.querySelector('[data-pdf]')); }, 400); });
</script>
<script>
(() => {
  const K = 'mg_prep_coche_' + location.pathname + location.search.replace(/[?&]t=\d+/, ''), cases = [...document.querySelectorAll('.cb')], vus = {};
  /* carrés des rubriques : retenus par leur nom ; les autres par leur rang, comme avant (rien de déjà coché ne se décale) */
  let rang = 0; const cles = cases.map(c => { if (!c.classList.contains('cbd')) return rang++; const k = c.dataset.k; vus[k] = (vus[k] || 0) + 1; return k + '#' + vus[k]; });
  let fait = []; try { fait = JSON.parse(localStorage.getItem(K) || '[]'); } catch (e) {}
  const pose = (c, on) => { c.classList.toggle('on', on); c.setAttribute('aria-checked', on ? 'true' : 'false'); };
  cases.forEach((c, i) => pose(c, fait.includes(cles[i])));
  const garder = () => { try { localStorage.setItem(K, JSON.stringify(cases.map((c, i) => c.classList.contains('on') ? cles[i] : null).filter(x => x !== null))); } catch (e) {} };
  const bascule = c => { pose(c, !c.classList.contains('on')); garder(); };
  cases.forEach(c => { (c.classList.contains('cbd') ? c.parentElement : c).addEventListener('click', () => bascule(c)); c.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); bascule(c); } }); });
})();
</script></body></html>`;
}

/* e-mail : message + résumé lisible dans toutes les messageries (styles en ligne) + lien vers le bon A4 */
function emailHtml(b, { message = '', lien = '', R = {} } = {}) {
  b = { ...b, allergenesProduits: allergenesBon(b) };
  const nomM = R.entreprise?.raisonSociale || 'Magnolia Traiteur';
  const td = 'padding:6px 8px;border:1px solid #ddd3bf;vertical-align:top;font-size:14px';
  const rows = b.lignes.map(l => l.type === 'titre' ? `<tr><td colspan="3" style="${td};background:#f6f1e5;font-weight:600;text-transform:uppercase;font-size:12px;color:#5b4a2e">${esc(l.designation)}</td></tr>`
    : `<tr><td style="${td}"><b>${esc(l.designation)}</b>${(l.detailBon ?? l.detail) ? `<br><span style="color:#666;font-size:12px">${nl(l.detailBon ?? l.detail)}</span>` : ''}${(b.metro?.parLigne?.get(l) || []).filter(x => !x.off && (x.n !== 0 || x.obs)).map(x => `<br>☐ <b>${x.n ?? '…'}</b> × ${esc(x.nom)}${x.remplace ? ` <span style="color:#666">(remplace ${esc(x.remplace)})</span>` : ''}${x.obs ? ` <span style="color:#9a3b1b">(${esc(x.obs)})</span>` : ''}`).join('')}${l.defImp ? `<br><span style="color:#33413a;font-size:12px">${DEF.texteHtml(l.definition)}</span>` : ''}${itemsTexte(l).length ? `<br><span style="font-size:13px">${itemsTexte(l).map(esc).join('<br>')}</span>` : ''}${l.note ? `<br><span style="color:#8a5a1f;font-size:12px">${nl(l.note)}</span>` : ''}</td><td style="${td};white-space:nowrap">${esc(qteTexte(l)) || '—'}</td><td style="${td};white-space:nowrap">${esc(l.qtePrepa) || ''}</td></tr>`).join('');
  const eq = ROLES.map(([k, lab]) => b[k].length ? `<b>${esc(lab)} :</b> ${esc(b[k].map(p => p.nom + (p.tel ? ' (' + p.tel + ')' : '')).join(', '))}<br>` : '').join('');
  const HV = horairesVus(b), hor = HORAIRES.filter(([k]) => HV[k]).map(([k, lab]) => `${esc(lab)} : <b>${esc(HV[k])}</b>`).join(' · ');
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1d2a24;max-width:680px">
${message ? `<p>${nl(message)}</p>` : ''}
${lien ? `<p><a href="${esc(lien)}" style="display:inline-block;background:#1d3b2f;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">Ouvrir le bon de préparation (A4, à imprimer)</a></p>` : ''}
<h2 style="color:#1d3b2f;font-size:18px;margin:18px 0 6px">${esc(b.client.nom)}${b.client.societe ? ' · ' + esc(b.client.societe) : ''}</h2>
<p style="margin:0 0 6px">${b.evenement.date ? `<b>${esc(dateLongue(b.evenement.date))}</b> · ` : ''}${esc(b.evenement.type || '')}${b.evenement.invites ? ` · <b>${esc(b.evenement.invites)} invités</b>` : ''}<br>${esc(lieuTexte(b))}${b.client.tel ? `<br>Téléphone du client : ${esc(b.client.tel)}` : ''}</p>
${hor ? `<p style="margin:0 0 6px">${hor}</p>` : ''}${eq ? `<p style="margin:0 0 6px">${eq}</p>` : ''}
${b.allergies || b.allergenesProduits.length ? `<p style="margin:0 0 6px;color:#b4412f">${b.allergies ? `<b>⚠ Allergies :</b> ${nl(b.allergies)}<br>` : ''}${b.allergenesProduits.length ? `Allergènes de la commande : ${esc(b.allergenesProduits.join(', '))}` : ''}</p>` : ''}
<table style="border-collapse:collapse;width:100%;margin-top:8px"><tr><th style="${td};background:#1d3b2f;color:#fff;text-align:left">À préparer</th><th style="${td};background:#1d3b2f;color:#fff;text-align:left">Qté devis</th><th style="${td};background:#1d3b2f;color:#fff;text-align:left">À préparer</th></tr>${rows}</table>
${b.remarques ? `<p style="margin-top:10px"><b>Remarque pour la préparation :</b><br>${nl(b.remarques)}</p>` : ''}
<p style="color:#888;font-size:12px;margin-top:16px">Document interne ${esc(nomM)} · ne pas transférer au client.</p></div>`;
}

const messageDefaut = (b, expediteur = '') => `Bonjour,\n\nVoici le bon de préparation de la commande de ${b.client.nom || 'notre client'}${b.evenement.date ? ' pour le ' + dateLongue(b.evenement.date) : ''}${b.evenement.invites ? ' (' + b.evenement.invites + ' invités)' : ''}.\nMerci de le vérifier et de me prévenir s’il manque quelque chose.\n\n${expediteur ? expediteur + '\n' : ''}Magnolia Traiteur`;
const smsTexte = (b, lien) => `Magnolia : bon de préparation ${b.client.nom || ''}${b.evenement.date ? ' du ' + dateCourte(b.evenement.date) : ''}${b.evenement.invites ? ', ' + b.evenement.invites + ' pers.' : ''}. A ouvrir : ${lien}`.replace(/\s+/g, ' ');


/* Messages à l'équipe (Jean-Luc, 2026-11-27) : un SMS ou un e-mail par groupe (régisseurs, livraison, personnel), rédigé par l'IA sur consigne */
const NOM_ROLE = { regisseurs: 'régisseurs', livreurs: 'livreurs', personnel: 'personnel sur l’événement', recuperateurs: 'livreurs de la récupération' };
/* récupération : jour, heure, lieu (par défaut celui de l'événement) et la liste de ce qu'il faut reprendre */
const recupInfos = b => { const r = b.recuperation || {}; return { quand: r.date ? dateCourte(r.date) : (b.evenement?.date ? dateCourte(b.evenement.date) : 'date à confirmer'), heure: b.horaires?.reprise || r.heure || '', lieu: r.lieu || lieuTexte(b) || 'à confirmer' }; };
const aRecuperer = b => (b.lignes || []).filter(l => l.type !== 'titre' && l.recup).map(l => { const it = itemsTexte(l); return it.length ? it.join(', ') : `${l.qtePrepa || l.qteDevis ? (l.qtePrepa || (String(l.qteDevis).replace('.', ',') + ' ' + nomUnite(l.qteDevis, l.unite)).trim()) + ' · ' : ''}${l.designation}`; });
function infosRole(b, role) {
  const h = horairesVus(b), e = b.evenement || {};
  const reg = (b.regisseurs || []).map(p => p.nom + (p.tel ? ' ' + p.tel : '')).join(', ');
  const L = [
    `Événement : ${e.type || 'événement'} de ${b.client.nom || 'notre client'}${b.client.societe ? ' (' + b.client.societe + ')' : ''}, ${e.date ? dateLongue(e.date) : 'date à confirmer'}${e.invites ? ', ' + e.invites + ' invités' : ''}`,
    `Lieu : ${lieuTexte(b) || 'à confirmer'}`,
  ];
  const hor = HORAIRES.filter(([k]) => h[k]).map(([k, lab]) => `${lab} : ${h[k]}`).join(' ; ');
  if (hor) L.push('Horaires : ' + hor);
  if (role === 'livreurs') { if (b.acces) L.push('Accès : ' + b.acces.replace(/\n/g, ' ')); if (b.contactSurPlace) L.push('Contact sur place : ' + b.contactSurPlace); else if (b.client.tel) L.push('Téléphone du client : ' + b.client.tel); }
  if (role === 'regisseurs') { if (avecRegisseur(b)) L.push('Présence : arrivée 1 heure avant le client, départ après le dernier invité'); if (b.client.tel) L.push('Téléphone du client : ' + b.client.tel); if (b.contactSurPlace) L.push('Contact sur place : ' + b.contactSurPlace); if (b.allergies) L.push('Allergies signalées : ' + b.allergies.replace(/\n/g, ' ')); }
  if (role === 'personnel' && reg) L.push('Régisseur : ' + reg);
  if (role === 'recuperateurs') { const r = recupInfos(b); L.splice(1, L.length - 1, `Récupération : ${r.quand}${r.heure ? ' à ' + r.heure : ''}`, 'Lieu : ' + r.lieu); if (b.acces) L.push('Accès : ' + b.acces.replace(/\n/g, ' ')); if (b.contactSurPlace) L.push('Contact sur place : ' + b.contactSurPlace); else if (b.client.tel) L.push('Téléphone du client : ' + b.client.tel); const a = aRecuperer(b); if (a.length) L.push('À récupérer : ' + a.join(' ; ')); return L; }
  if (role !== 'personnel' && b.remarques) L.push('Remarque pour la préparation : ' + b.remarques.replace(/\n/g, ' '));
  return L;
}
function modeleMessage(b, role, canal) {
  const e = b.evenement || {}, h = b.horaires || {};
  const quand = e.date ? dateCourte(e.date) : 'date à confirmer';
  if (role === 'recuperateurs') {
    const r = recupInfos(b), a = aRecuperer(b);
    if (canal === 'sms') return { sujet: '', texte: `Magnolia : récupération ${b.client.nom || ''} le ${r.quand}${r.heure ? ' à ' + r.heure : ''}. Adresse : ${r.lieu}.${a.length ? ' À reprendre : ' + a.join(', ') + '.' : ''} Merci de confirmer.`.replace(/\s+/g, ' ') };
    return { sujet: `Magnolia · Récupération ${b.client.nom || ''} · ${r.quand}`, texte: `Bonjour,\n\nVoici les informations pour la récupération du matériel :\n\n${infosRole(b, role).map(x => '• ' + x).join('\n')}\n\nMerci de me confirmer votre présence.\n\nMagnolia Traiteur` };
  }
  if (canal === 'sms') {
    const heure = role === 'livreurs' ? (h.depart ? 'départ labo ' + h.depart : '') + (h.livraison ? (h.depart ? ', ' : '') + 'livraison ' + h.livraison : '') : [h.debut && 'début ' + h.debut, h.fin && 'fin ' + h.fin].filter(Boolean).join(', ') || (h.livraison ? 'arrivée ' + h.livraison : '');
    return { sujet: '', texte: `Magnolia : ${role === 'livreurs' ? 'livraison' : 'événement'} ${b.client.nom || ''} le ${quand}${heure ? ' (' + heure + ')' : ''}. Adresse : ${lieuTexte(b) || 'à confirmer'}.${role === 'livreurs' && b.contactSurPlace ? ' Contact : ' + b.contactSurPlace + '.' : ''} ${role === 'regisseurs' && avecRegisseur(b) ? 'Présence : 1 h avant le client, jusqu’au départ du dernier invité. ' : ''}Merci de confirmer.`.replace(/\s+/g, ' ') };
  }
  return { sujet: `Magnolia · ${role === 'livreurs' ? 'Livraison' : 'Événement'} ${b.client.nom || ''} · ${quand}`, texte: `Bonjour,\n\nVoici les informations pour ${role === 'livreurs' ? 'la livraison' : 'l’événement'} du ${quand} :\n\n${infosRole(b, role).map(x => '• ' + x).join('\n')}\n\nMerci de me confirmer votre présence.\n\nMagnolia Traiteur` };
}
function promptMessage({ b, role, canal, consigne = '', texte = '', sujet = '', expediteur = '' }) {
  const sms = canal === 'sms';
  return `Tu rédiges, pour ${expediteur || 'l’équipe'} de Magnolia Traiteur (traiteur événementiel), un ${sms ? 'SMS' : 'e-mail'} INTERNE destiné au groupe « ${NOM_ROLE[role] || role} » qui travaille sur un événement.
Informations du bon de préparation (n’en invente aucune autre ; aucun prix) :
${infosRole(b, role).map(x => '- ' + x).join('\n')}
Règles : français, tutoiement interdit (vouvoiement collectif « vous »), ton direct et cordial, phrases courtes, les heures et l’adresse bien visibles, demande de confirmation à la fin. ${sms ? 'SMS : 320 caractères maximum, sans emoji, commence par « Magnolia : ».' : 'E-mail : 6 à 14 lignes, avec un objet court, signé « Magnolia Traiteur ».'}
${consigne ? 'Consigne de la personne qui envoie (prioritaire) : ' + consigne + '\n' : ''}${texte ? 'Brouillon actuel à améliorer :' + (sms ? '' : '\nObjet : ' + sujet) + '\n' + texte + '\n' : ''}
Réponds uniquement en JSON : {${sms ? '' : '"sujet": "...", '}"texte": "..."}`;
}

module.exports = { REG_FORFAIT, manquesBon, qteTexte, nomItem,
  THEMES, themeDe, grouperLignes,
  cautionNette, cautionDoc,
  catalogueAjout,
  consignesDevis, totauxDoc, itemsDepuisDetail, ACC_G, accompsPour, horairesVus, ROLE_RECUP, ROLES_MSG, aRecuperer, completerLignes, itemsNappe, qteAuto, choixProduit, choixProduits, NOM_ROLE, modeleMessage, promptMessage, infosRole, LISTES, listesPrepa, compoDe, listeDe, itemsTexte, ROLES, HORAIRES, bonDepuis, lignesDepuisDevis, nettoyer, documentHtml, emailHtml, messageDefaut, smsTexte, titreBon, dateCourte, allergenesDe };
