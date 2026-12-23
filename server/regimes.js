'use strict';
/* Régimes et allergies (Jean-Luc, 2026-12-23) : « que Barbara ait accès à la composition des produits dans les menus, au lactose, à toutes
   les possibilités, pour qu'elle puisse faire des devis sur mesure en retirant les produits qui ne correspondraient pas au client ».
   - elementsDe : ce que contient une fiche, élément par élément (choix de la formule, composition, plateaux de Gestion des plateaux) ;
   - juger : cet élément convient-il au client ? « non », « a_verifier » ou « ok » ;
   - adaptation d'une ligne de devis (champ `adaptation`) : éléments retirés, remplacés, pour tous ou pour quelques personnes.
   RÈGLE DE SÉCURITÉ : « ok » seulement si l'information est ÉCRITE sur une fiche (allergènes cochés à la main, régime de la fiche).
   Rien de renseigné, ou allergènes cochés d'office par le programme (allergenesAuto) = « a_verifier », jamais « ok ». Le nom d'un plat
   peut faire dire « non » (prudence), jamais « ok ». */
const { esc } = require('./util');
const { ORDRE, allergenesTexte } = require('./allergenes');
const DC = require('./devis-compo');

const net = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[’']/g, ' ');
const cle = t => net(t).replace(/[^a-z0-9]+/g, ' ').trim();
const propreNom = t => String(t || '').replace(/\*\*/g, '').replace(/^\s*[-•]\s*/, '').replace(/[\s,;.]+$/, '').replace(/\s*\n+\s*/g, ' ').trim();

const REGIMES = { vegetarien: 'végétarien', vegan: 'végan', sans_porc: 'sans porc', halal: 'halal', casher: 'casher', sans_alcool: 'sans alcool' };
/* « lactose » et « gluten » dits par le client → allergène de la fiche */
const ALIAS = { lactose: 'Lait', lait: 'Lait', laitier: 'Lait', gluten: 'Gluten', ble: 'Gluten', oeuf: 'Œufs', poisson: 'Poissons', crustace: 'Crustacés', crevette: 'Crustacés', mollusque: 'Mollusques', coquillage: 'Mollusques', arachide: 'Arachides', cacahuete: 'Arachides', cacahouete: 'Arachides', soja: 'Soja', noix: 'Fruits à coque', noisette: 'Fruits à coque', amande: 'Fruits à coque', pistache: 'Fruits à coque', cajou: 'Fruits à coque', 'fruit a coque': 'Fruits à coque', celeri: 'Céleri', moutarde: 'Moutarde', sesame: 'Sésame', sulfite: 'Sulfites', lupin: 'Lupin' };
const CLE_AL = new Map(ORDRE.map(a => [cle(a).replace(/s\b/g, ''), a]));
const allergeneDe = t => { const k = cle(t).replace(/^(sans|produits?|allergie (au|a la|aux|a)) /, '').replace(/s\b/g, '').replace(/^(au|aux|a la|le|la|les|de) /, ''); return CLE_AL.get(k) || ALIAS[k] || ''; };

const RE = {
  porc: /\b(porc|porcs|jambons?|lardons?|lard|bacon|chorizo|saucissons?|saucisses?|andouille|andouillette|rosette|coppa|pancetta|prosciutto|serrano|speck|mortadelle|salami|boudins?|rillettes?(?! de (?:saumon|thon|poisson|poulet|canard|sardine|maquereau))|cochon|travers|charcuteries?|filet mignon|flammekueche|carbonara|pates? (?:de campagne|en croute)|gelatine)\b/,
  viande: /\b(viandes?|boeuf|veau|agneau|mouton|poulet|poulets|volailles?|dinde|canard|magret|foie gras|oie|pintade|caille|lapin|chevreau|cabri|kefta|merguez|chawarma|shawarma|pastrami|bresaola|carpaccio|steak|burgers? (?:de )?boeuf|bolognaise|coq|grenouilles?|escargots?|kebab|kebbe|poularde|cassoulet|parmentier|blanquette|osso buco|confit de canard|rosbif|roast beef|entrecote|gesiers?)\b/,
  poisson: /\b(poissons?|saumons?|thon|cabillaud|dorade|daurade|bar grille|sole|truite|anchois|sardines?|maquereaux?|colin|merlu|espadon|morue|accras?|acras?|tarama|caviar|lotte|crevettes?|gambas|langoustines?|homard|langouste|crabe|tourteau|ecrevisses?|surimi|moules?|huitres?|calamars?|encornets?|poulpe|chatrou|seiches?|palourdes?|coquillages?|bulots?|saint jacques|lambis?|fruits de mer|nuoc mam|sushis?|sashimis?)\b/,
  alcool: /\b(vins?|champagne|cremant|prosecco|rhum|cognac|armagnac|porto|madere|whisky|kirsch|grand marnier|cointreau|liqueurs?|punch|planteur|ti punch|biere|sangria|cocktail mojito|bourguignon|coq au vin|flambee?s?|baba|limoncello|amaretto|marsala)\b/,
  animal: /\b(miel|gelatine|beurre|fromages?|cremes?|oeufs?|chevre|mozzarella|burrata|parmesan|comte|feta|ricotta|mascarpone|paneer|yaourt|lait(?! de (?:coco|soja|amande))|mayonnaise|ghee)\b/,
};
RE.viandeOuPoisson = { test: t => RE.porc.test(t) || RE.viande.test(t) || RE.poisson.test(t) };

/* besoins du client → listes propres ; un mot non reconnu parmi les 14 allergènes devient un aliment à éviter (kiwi, coriandre…) */
function besoins(b = {}) {
  const L = v => (Array.isArray(v) ? v : v ? [v] : []).map(x => String(x || '').trim().slice(0, 60)).filter(Boolean).slice(0, 20);
  const al = new Set(), al2 = new Set(), rg = new Set(L(b.regimes).map(x => cle(x).replace(/ /g, '_').replace(/^vegane?$/, 'vegan').replace(/^vegetalien(ne)?$/, 'vegan').replace(/^vegetarien(ne)?$/, 'vegetarien')).filter(x => REGIMES[x]));
  for (const x of [...L(b.allergenes), ...L(b.aliments)]) { const a = allergeneDe(x); if (a) al.add(a); else al2.add(x); }
  /* « sans gluten », « sans lactose » rangés par erreur dans les régimes */
  for (const x of L(b.regimes)) { const k = cle(x).replace(/ /g, '_'); if (rg.has(k) || /^veg[ae]/.test(k)) continue; const a = allergeneDe(x); if (a) al.add(a); else al2.add(x); }
  const lactose = [...L(b.allergenes), ...L(b.aliments), ...L(b.regimes)].some(x => /lactose/i.test(x));
  return { allergenes: ORDRE.filter(a => al.has(a)), regimes: [...rg], aliments: [...al2], ...(lactose ? { lactose: true } : {}) };
}
const vide = b => !b.allergenes.length && !b.regimes.length && !b.aliments.length;
const texteBesoins = b => [...b.allergenes.map(a => 'sans ' + (a === 'Lait' ? (b.lactose ? 'lait ni lactose' : 'lait') : a.toLowerCase())), ...b.regimes.map(r => REGIMES[r]), ...b.aliments.map(a => 'sans ' + a.toLowerCase())].join(', ');

/* informations écrites d'une fiche ou d'un plateau */
const infoFiche = p => ({ allergenes: [...new Set([...(p.allergenes || []), ...(p.allergenesPlateaux || [])])],
  source: (p.allergenes || []).length ? (p.allergenesAuto ? 'auto' : 'fiche') : p.sansAllergene ? 'fiche' : 'absent', regime: p.regime || '', halal: !!p.halal });

/* { etat: 'non' | 'a_verifier' | 'ok', raisons: [] } */
function juger(e, b) {
  const t = cle([e.nom, e.composition].filter(Boolean).join(' ')), non = [], voir = [];
  const probables = b.allergenes.length ? allergenesTexte(e.nom, e.composition || '') : [];
  for (const a of b.allergenes) {
    if ((e.allergenes || []).includes(a)) non.push(`contient ${a.toLowerCase()}${e.source === 'auto' ? ' (coché d’office, à vérifier)' : ''}`);
    else if (e.source !== 'fiche') { if (probables.includes(a)) non.push(`${a.toLowerCase()} probable d’après son nom ou sa recette`); else voir.push(`${a.toLowerCase()} : ${e.source === 'auto' ? 'allergènes cochés d’office, pas encore vérifiés' : 'allergènes non renseignés'}`); }
    else if (probables.includes(a)) voir.push(`${a.toLowerCase()} : pas coché sur la fiche mais possible d’après son nom ou sa recette`);
  }
  const veg = e.regime === 'vegetarien' || e.regime === 'vegan';
  for (const r of b.regimes) {
    if (r === 'vegetarien' || r === 'vegan') {
      if (e.regime === 'vegan' || (r === 'vegetarien' && veg)) { if (RE.viandeOuPoisson.test(t)) voir.push('fiche notée ' + REGIMES[e.regime] + ', mais viande ou poisson dans le nom ou la recette'); }
      else if (RE.viandeOuPoisson.test(t) || (e.allergenes || []).some(a => ['Poissons', 'Crustacés', 'Mollusques'].includes(a))) non.push('viande ou poisson');
      else if (r === 'vegan' && ((e.allergenes || []).some(a => ['Lait', 'Œufs'].includes(a)) || RE.animal.test(t))) non.push('lait, œuf ou autre produit animal');
      else voir.push('pas noté ' + REGIMES[r] + ' sur la fiche');
    } else if (r === 'sans_porc') {
      if (RE.porc.test(t) && !e.halal) non.push('porc ou charcuterie');
      else if (!veg && !e.halal) voir.push('absence de porc non écrite sur la fiche');
    } else if (r === 'halal') {
      if (!e.halal && (RE.porc.test(t) || RE.alcool.test(t))) non.push('porc ou alcool');
      else if (!e.halal) voir.push('pas noté halal sur la fiche');
    } else if (r === 'casher') {
      if (RE.porc.test(t) || (e.allergenes || []).some(a => ['Crustacés', 'Mollusques'].includes(a))) non.push('interdit en casher');
      else voir.push('aucune fiche n’est certifiée casher');
    } else if (r === 'sans_alcool') { if (RE.alcool.test(t)) non.push('alcool'); else if (!e.halal) voir.push('absence d’alcool non écrite sur la fiche'); }
  }
  for (const a of b.aliments) {
    const m = cle(a).split(' ').filter(w => w.length > 2 && !/^(sans|les|des|pas|aux)$/.test(w)).map(w => w.replace(/(s|x)$/, ''));
    if (m.length && m.every(w => new RegExp('\\b' + w + '(s|x)?\\b').test(t))) non.push('contient ' + a.toLowerCase()); else voir.push(a.toLowerCase() + ' : non cité, à confirmer');
  }
  return non.length ? { etat: 'non', raisons: non } : voir.length ? { etat: 'a_verifier', raisons: voir } : { etat: 'ok', raisons: [] };
}

/* éléments d'une fiche. ctx = { parTitre: Map(cle → fiche), plateaux: Map(id → plateau), formule: { plateaux } } */
const parTitre = produits => { const m = new Map(); for (const p of produits || []) { if (!p || p.fusionneDans) continue; const k = cle(propreNom(p.titre)); if (k && (!m.has(k) || m.get(k).statut === 'masque')) m.set(k, p); } return m; };
function elementsDe(p, { titres = new Map(), plateaux = new Map(), formule = null } = {}) {
  const out = [], vus = new Set();
  const ajoute = e => { const nom = propreNom(e.nom); if (!nom || vus.has(cle(nom))) return; vus.add(cle(nom)); out.push({ ...e, nom }); };
  const lie = nom => { const n = propreNom(nom), f = titres.get(cle(n)) || titres.get(cle(n.split(/\s*[:(]/)[0])); return f && f.slug !== p.slug ? { ...infoFiche(f), fiche: f.slug } : { allergenes: [], source: 'absent', regime: '', halal: false }; };
  for (const g of p?.groupes || []) {
    if (/dur[ée]e|heure|format|boisson|alcool|\bsac\b|couverts/i.test(g.id || g.titre || '')) continue; /* boissons, sac, couverts d'un plateau repas : options à part, pas le menu */
    for (const o of g.options || []) ajoute({ nom: o.label, groupe: String(g.titre || g.id || ''), choix: !g.compris, ...(+o.supCents > 0 ? { supCents: +o.supCents } : {}), ...lie(o.label) });
  }
  if (!out.length) for (const b of DC.composition(p) || []) for (const i of b.items) if (!/\bpi[eè]ces? (?:sal|sucr|par)/i.test(i)) ajoute({ nom: i, groupe: b.titre || '', ...lie(i) });
  for (const c of formule?.plateaux || []) {
    const x = plateaux.get(c.id); if (!x || x.archive) continue;
    ajoute({ nom: x.nom, groupe: 'Plateaux de la formule', plateauId: x.id, type: x.type || '', composition: String(x.composition || '').slice(0, 1500), ...infoFiche(x), regime: '', halal: false });
  }
  /* la fiche entière est végétarienne / végane / halal : ses éléments aussi */
  if (p?.regime || p?.halal) for (const e of out) { e.regime = e.regime || p.regime || ''; e.halal = e.halal || !!p.halal; }
  return out;
}
const trouver = (els, nom) => { const k = cle(propreNom(nom)); if (!k) return null; const ex = els.find(e => cle(e.nom) === k); if (ex) return ex; const P = els.filter(e => cle(e.nom).includes(k) || (cle(e.nom).length > 6 && k.includes(cle(e.nom)))); return P.length === 1 ? P[0] : null; };

/* ---------- adaptations d'une ligne de devis : champ `adaptations` = [{ besoins, texte, pour, retraits: [{ nom, par }], incompatibles, aVerifier }] ----------
   Plusieurs groupes possibles sur le même menu : 3 personnes sans lactose, 2 végans… ; `pour` vide = tous les invités. */
const adaptationsDe = l => (Array.isArray(l?.adaptations) ? l.adaptations : []).filter(a => a && Array.isArray(a.retraits) && a.retraits.length);
const partielle = a => +a?.pour > 0;
const memes = (a, b) => cle(propreNom(a)) === cle(propreNom(b));
const detailRetrait = r => r.par ? `${r.nom} remplacé par ${r.par}` : `sans ${r.nom}`;
const phrase = a => `${partielle(a) ? `Pour ${a.pour} personne${a.pour > 1 ? 's' : ''}` : 'Pour tous'}${a.texte ? ` (${a.texte})` : ''} : ${a.retraits.map(detailRetrait).join(' ; ')}`;
/* encadré du devis client : on dit ce qui change, sans jamais garantir l'absence d'un allergène */
const html = l => { const A = adaptationsDe(l); return A.length ? `<small class="dv-adapt"><b>Adapté à votre demande</b>${A.map(a => `<br>${esc(phrase(a))}.`).join('')}</small>` : ''; };
/* élément retiré pour TOUS les invités (sinon le menu reste entier pour les autres) */
const retraitDe = (l, nom) => adaptationsDe(l).filter(a => !partielle(a)).flatMap(a => a.retraits).find(r => memes(r.nom, nom)) || null;
/* « Votre entrée : A, B, C » écrit sur une seule ligne : le nom retiré sort de la liste */
function dansUneListe(texte, l) {
  let t = String(texte);
  for (const r of adaptationsDe(l).filter(a => !partielle(a)).flatMap(a => a.retraits)) {
    const n = propreNom(r.nom), i = n.length > 3 ? t.toLowerCase().indexOf(n.toLowerCase()) : -1;
    if (i >= 0) t = (t.slice(0, i) + (r.par || '\u0000') + t.slice(i + n.length)).replace(/,\s*\u0000|\u0000\s*,\s*|\u0000/, '');
  }
  return /:\s*[.*]*\s*$/.test(t) ? '' : t;
}
/* composition affichée : l'élément retiré disparaît, son remplaçant prend sa place */
function surBlocs(blocs, l) {
  if (!blocs || !adaptationsDe(l).some(a => !partielle(a))) return blocs;
  return blocs.map(b => ({ ...b, items: b.items.flatMap(i => { const r = retraitDe(l, i); return !r ? [dansUneListe(i, l)] : r.par ? [r.par] : []; }).filter(Boolean) })).filter(b => b.items.length || b.notes.length);
}
/* nouvelle demande pour le même groupe : complète l'ancienne (une allergie déjà notée n'est jamais perdue) ; autre groupe : s'ajoute */
const union = (a = [], b = []) => [...new Set([...a, ...b])];
const memeGroupe = (l, pour, texte) => adaptationsDe(l).find(a => partielle(a) ? a.pour === pour && (!texte || a.texte === texte) : !pour) || null;
const fusion = (a, b) => ({ allergenes: union(a?.allergenes, b?.allergenes), regimes: union(a?.regimes, b?.regimes), aliments: union(a?.aliments, b?.aliments), ...(a?.lactose || b?.lactose ? { lactose: true } : {}) });

module.exports = { REGIMES, besoins, vide, texteBesoins, infoFiche, juger, parTitre, elementsDe, trouver, propreNom, cle, memes, adaptationsDe, partielle, phrase, html, surBlocs, retraitDe, memeGroupe, fusion };
