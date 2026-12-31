'use strict';
/* Heures par personne, calculées depuis le Planning des prestations (Jean-Luc, 2026-12-30).
   - prestation : du début à la fin (heures du planning, ou de la personne si elle a les siennes) ;
   - livraison / récupération : JAMAIS le créneau (« entre 15 h 30 et 17 h » n'est pas 1 h 30 de travail) mais un barème aller + retour
     selon la distance depuis le laboratoire (« 1 heure pour y aller, 1 heure pour le retour, ça fait 2 heures ») ;
   - deux missions de la même personne en même temps ne comptent qu'une fois (tournée, livreur qui reste servir) ;
   - une durée ou des horaires corrigés à la main (panne, embouteillage…) passent devant tout le reste ;
   - une ligne sans nom, ou avec moins de noms que prévu (« 3 SERV »), est signalée.
   Les « participants » repris de Teamleader sont les personnes qui voient l'agenda, pas celles qui travaillent : jamais comptés.
   Fonctions pures, testées dans test/planning-heures.test.js ; routes /api/admin/planning/heures* dans server/index.js. */
const crypto = require('crypto');
const MC = require('../public/js/planning-creneaux');
const { norm } = require('./util');

/* temps de trajet pour UN aller, selon les km par la route ; au-delà du dernier palier : 1 h par 60 km */
const BAREME = { paliers: [{ km: 10, min: 30 }, { km: 20, min: 45 }, { km: 35, min: 60 }, { km: 50, min: 75 }, { km: 70, min: 90 }, { km: 100, min: 120 }], surPlace: 0, inconnu: 60 };
/* km moyens par la route depuis Villebon-sur-Yvette quand on ne connaît que le département */
const KM_DEPT = { 75: 25, 77: 50, 78: 30, 91: 15, 92: 18, 93: 38, 94: 25, 95: 45 };

const entier = (v, min, max, def) => { const n = Math.round(+v); return v === '' || v == null || !Number.isFinite(n) ? def : Math.min(max, Math.max(min, n)); };
function baremeNet(b) {
  return { paliers: BAREME.paliers.map((p, i) => ({ km: p.km, min: entier(b?.paliers?.[i]?.min, 5, 600, p.min) })), surPlace: entier(b?.surPlace, 0, 240, BAREME.surPlace), inconnu: entier(b?.inconnu, 5, 600, BAREME.inconnu) };
}
function aller(km, b) {
  if (km == null) return b.inconnu;
  const p = b.paliers.find(x => km <= x.km); if (p) return p.min;
  return Math.max(b.paliers[b.paliers.length - 1].min, Math.ceil(km / 15) * 15);
}
const trajet = (km, b = BAREME) => aller(km, b) * 2 + b.surPlace;

/* « 2 h 30 », « 2h30 », « 2:30 », « 2,5 », « 90 min » → minutes ; null si illisible */
function lireDuree(v) {
  const t = String(v ?? '').trim().toLowerCase().replace(',', '.'); let m;
  if ((m = /^(\d{1,3})\s*(?:min|mn|m)$/.exec(t))) return +m[1];
  if ((m = /^(\d{1,2})\s*(?:h|:)\s*(\d{1,2})?\s*(?:min|mn)?$/.exec(t))) return +m[1] * 60 + +(m[2] || 0);
  if ((m = /^\d{1,2}(\.\d{1,2})?$/.exec(t))) return Math.round(+t * 60);
  return null;
}
const dureeTxt = m => { m = Math.round(m || 0); const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ' ' + String(r).padStart(2, '0') : ''}` : m ? r + ' min' : '0 h'; };

/* ---------- distance ---------- */
/* code postal lu dans l'adresse, sinon arrondissement (« 8e ») ou département (« 92 ») en fin de titre */
function ouEstCe(x) {
  const tout = MC.titreDe(x), cp = /\b(\d{5})\b(?!.*\b\d{5}\b)/.exec(String(x.lieu || '').replace(/\n/g, ' ')) || /\b((?:75|77|78|9[1-5])\d{3})\b/.exec(tout);
  if (cp) return { cp: cp[1], dept: cp[1].slice(0, 2) };
  for (const t of [tout.split(' - ').pop(), tout]) {
  const sans = t.replace(/\d{1,2}\s*(?:h|:)\s*\d{0,2}/gi, ' ').replace(/\d+\s*(?:px|pax|pers\w*|serv\w*|kg|l|cl|pcs)\b/gi, ' ');
  const arr = /\b(1er|\d{1,2}\s?(?:e|è|eme|ème))\b/i.exec(sans); if (arr && parseInt(arr[1], 10) <= 20) return { cp: '', dept: '75' };
  const d = /(?:^|\s)(75|77|78|9[1-5])(?=\s|$|\/)/.exec(sans); if (d) return { cp: '', dept: d[1] };
  }
  return { cp: '', dept: '' };
}
function kmDe(x, kmParCp) {
  const o = ouEstCe(x), k = o.cp && kmParCp && (kmParCp instanceof Map ? kmParCp.get(o.cp) : kmParCp[o.cp]);
  if (k) return { km: Math.round(k), base: 'cp ' + o.cp };
  if (KM_DEPT[o.dept]) return { km: KM_DEPT[o.dept], base: 'dept ' + o.dept };
  return { km: null, base: '' };
}

/* ---------- personnes ---------- */
const cleP = n => norm(n).replace(/[^a-z0-9]+/g, ' ').trim();
/* « BEN » → le Ben de l'équipe s'il n'y en a qu'un ; « HERM » / « STEPH » (5 lettres ou moins) = début d'un prénom de l'équipe */
function resoudre(nom, connus) {
  const k = cleP(nom); if (!k) return null;
  const exact = (connus || []).find(p => cleP(p.nom) === k); if (exact) return { nom: exact.nom, tel: exact.tel || '', cle: k };
  if (!k.includes(' ')) for (const test of [p => cleP(p.nom).split(' ')[0] === k, p => k.length >= 4 && k.length <= 5 && cleP(p.nom).split(' ')[0].startsWith(k)]) {
    const L = [...new Map((connus || []).filter(test).map(p => [cleP(p.nom), p])).values()];
    if (L.length === 1) return { nom: L[0].nom, tel: L[0].tel || '', cle: cleP(L[0].nom) };
    if (L.length) break;
  }
  const beau = !k.includes(' ') && nom === nom.toLocaleUpperCase('fr-FR') ? nom[0] + nom.slice(1).toLocaleLowerCase('fr-FR') : nom;
  return { nom: beau.trim(), tel: '', cle: k };
}
const PAS_UN_NOM = /\b(serv\w*|bar\w*|chefs?|dj|anim\w*|lieu|vigiles?|magiciens?|aide|install?\w*|cuisto\w*|table|liv|equipe|son|sa|com|prepa|recept|recup\w*|enf\w*|extras?|devis|signe|accord|client|traiteur|reporte|cc|c|stand)\b/;
const BARRES = /\/\/.+?\/\//;
const RE_SORTIE = /\b(LIV|R[EÉ]CU[PO]S?)\b/i;
/* prénoms écrits dans le titre à la mode Teamleader : « **MARCUS + 7 SERV //CLIENT// », « BEN LIV 17H DURAND 91 ».
   Un prénom suivi de « ? » est à confirmer : il n'est pas compté. attendus = nombre de personnes annoncées par le titre. */
function lireTitre(x) {
  const t = MC.titreDe(x).replace(/^[*#\s]+/, ''), barres = BARRES.test(t);
  let code = barres ? t.split('//')[0] : t, sortie = false;
  const seg = code.split(' - ').filter(s => RE_SORTIE.test(s)).pop();
  if (seg) { sortie = true; code = seg.slice(0, RE_SORTIE.exec(seg).index); } else if (!barres) return { noms: [], doutes: [], attendus: 0, sortie };
  const noms = [], doutes = []; let anonymes = 0;
  for (const brut of code.split(/\s*(?:\+|,|\bET\b)\s*|(?<=\?)\s+(?=[A-Z])/).flatMap(b => /LIEU/i.test(b) ? [b] : b.split(/\s*&\s*/))) {
    /* « ???? », « SERV? », « REGI ?? » : une personne prévue, sans nom */
    if (!sortie && (/^\s*\?+\s*$/.test(brut) || /^\W*(SERV|BAR|R[EÉ]?GII?E?|CHEF|CUISTO)\W*$/i.test(brut))) { anonymes++; continue; }
    const nb = /(\d+)\s*(?:SERV|BAR|CHEF|CUISTO|ANIM|EXTRA)/i.exec(brut); if (nb) { anonymes += Math.min(40, +nb[1]); continue; }
    const doute = brut.includes('?'), n = brut.replace(/\bR[EÉ]?GII?E?\b/gi, ' ').replace(/[?*#.]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/^[A-Za-zÀ-ÿ'’-]{2,}( [A-Za-zÀ-ÿ'’-]{2,})?$/.test(n) || PAS_UN_NOM.test(norm(n))) continue;
    (doute ? doutes : noms).push(n);
  }
  return { noms, doutes, attendus: anonymes + noms.length + doutes.length, sortie };
}

const VIDES = new Set('traiteur buffet cocktail anniversaire anniv mariage event evenement entreprise antillais chinois indien libanais africain paella couscous recup recuo recept liv pers pax install prestation devis signe accord client paris'.split(' '));
const motsClient = x => { const t = MC.titreDe(x), m = /\/\/(.+?)\/\//.exec(t); return norm(m ? m[1] : t).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !/^\d/.test(w) && !VIDES.has(w)); };
const memeClient = (a, b) => { const A = new Set(motsClient(a)); return motsClient(b).some(w => A.has(w)); };
const clientDe = x => { const t = MC.titreDe(x).replace(/^[*#\s]+/, ''), m = /\/\/(.+?)\/\//.exec(t); return (m ? m[1] : t.includes('//') ? t.split('//')[0] : t.split(' - ').filter(s => RE_SORTIE.test(s)).pop() || t).replace(/^[?*\s]+/, '').trim(); };

/* retrait de produits chez un restaurateur ou un fournisseur : la distance du client ne vaut pas */
const PRODUITS = /\b(antillais|indien|chinois|libanais|africain|japonais|fromages?|huitres?|paella|gateaux?|buches?|sushis?|couscous|saumon|croquembouche|charcut\w*|salades?|fruits? de mer)\b/;
const jourN = d => Math.round(Date.parse(d + 'T12:00:00Z') / 864e5);
const idMission = (ligne, cle) => crypto.createHash('sha1').update(ligne + '|' + cle).digest('hex').slice(0, 24);

/* lignes = celles de /actions/agenda (planning seulement), complétées de livreur, personnelBon, recupBon ;
   equipes = Map(id → { personnes: [{ nom, tel }], exclus: [cle], sansObjet }) ; corrections = Map(idMission → { debut, fin, minutes, note }) */
function calculer({ lignes, du, au, connus = [], bareme = BAREME, kmParCp, equipes = new Map(), corrections = new Map(), aujourdhui = '' }) {
  const L = [];
  for (const x of lignes) {
    L.push(x);
    if (x.recupBon?.noms?.length) L.push({ id: x.id + '~recup', date: x.recupBon.date || x.date, heure: x.recupBon.heure || '', heureFin: '', motif: 'RECUP //' + clientDe(x) + '//', lieu: x.lieu, lien: x.lien, devisId: x.devisId, genreChoisi: 'retrait', personnelBon: x.recupBon.noms.map(p => ({ ...p, role: 'Livreur' })) });
  }
  /* 3 jours de marge : distance lue sur la livraison de la veille, prestation qui passe minuit ; retirés du résultat à la fin */
  const J0 = jourN(du) - 3, J1 = jourN(au) + 3, dedans = l => l.date >= du && l.date <= au;
  const dans = L.filter(x => { const j = jourN(x.date); return j >= J0 && j <= J1; });
  let out = [];
  for (const x of dans) {
    const g = MC.genreDe(x); if (g === 'tache' || MC.estCC(x) || /REPORT[EÉ]|ANNUL[EÉ]/.test(MC.titreDe(x))) continue;
    const T = lireTitre(x), barres = MC.titreDe(x).includes('//'), reception = /^\W*R[EÉ]CEPT/i.test(MC.titreDe(x)), eq = equipes.get(x.id) || {}, exclus = new Set(eq.exclus || []);
    /* RECEPT°, PREPA… sans nom de client entre // // : travail interne, sauf si une personne y est notée */
    const bon = x.personnelBon || [], signe = x.type === 'devisSigne', prevus = T.attendus || (T.sortie ? 0 : x.attendus || 0);
    /* devis signé sans personnel au devis ni au bon = simple livraison */
    const presta = g === 'prestation', sortieSeule = presta && (T.sortie || (signe && !prevus && !bon.some(p => p.role !== 'Livreur') && !(eq.personnes || []).length)), type = presta && !sortieSeule ? 'prestation' : g === 'retrait' || g === 'partenaire' ? 'recup' : 'livraison';
    const P = new Map(), ajoute = (nom, genre, source, tel, avance) => { const r = resoudre(String(nom || '').trim(), connus); if (!r || exclus.has(r.cle)) return; const k = r.cle + '|' + genre; if (![...P.values()].some(p => p.genre === genre && (p.cle === r.cle || (source === 'titre' && !r.cle.includes(' ') && p.cle.split(' ')[0] === r.cle)))) P.set(k, { ...r, tel: tel || r.tel, genre, source, ...(avance ? { avance } : {}) }); };
    const route = reception ? 'prestation' : type === 'recup' ? 'recup' : 'livraison';
    if (x.livreur?.nom) ajoute(x.livreur.nom, route, x.livreur.bon ? 'bon' : 'livreur', x.livreur.tel);
    (eq.personnes || []).forEach(p => ajoute(p.nom, type, 'planning', p.tel));
    bon.forEach(p => ajoute(p.nom, p.role === 'Livreur' ? route : type, p.deroule ? 'deroule' : 'bon', p.tel, p.avance));
    if (type === 'prestation' || !P.size) T.noms.forEach(n => ajoute(n, type, 'titre'));
    const gens = [...P.values()];
    if (presta && !barres && x.type !== 'devisSigne' && !x.dossier && !gens.length) continue;
    const d = type === 'prestation' && gens.every(p => p.genre === 'prestation') ? { km: null, base: '' } : kmDe(x, kmParCp);
    const base = { id: x.id, date: x.date, heure: x.heure || '', heureFin: x.heureFin || '', type, client: clientDe(x), titre: MC.titreDe(x), lieu: x.lieu || '', lien: x.lien || '', devisId: x.devisId || '', km: d.km, kmBase: d.base, sansObjet: !!eq.sansObjet, ...(x.lieuSeul ? { lieuSeul: true } : {}), x };
    const pl = MC.plage(x, 'prestation');
    base.personnes = gens.map(p => {
      const o = { cle: p.cle, nom: p.nom, tel: p.tel || '', genre: p.genre, source: p.source, mission: idMission(x.id, p.cle + '|' + p.genre) }, c = corrections.get(o.mission);
      const j = jourN(x.date) * 1440, m0 = MC.minutes(x.heure), mf = MC.minutes(x.heureFin);
      if (p.genre === 'prestation') {
        const f = pl ? (mf != null && mf < m0 ? mf + 1440 : pl.f) : null;
        o.prevu = pl ? f - m0 : 0; o.sansFin = !!pl?.estimee; o.sansHeure = !pl;
        o.d = j + (m0 ?? 0); o.f = o.d + o.prevu;
        if (p.avance && pl) { o.avance = p.avance; o.prevu += p.avance; o.d -= p.avance; } /* régisseur d'un lieu : arrivé 1 heure avant le client */
      } else {
        o.prevu = trajet(d.km, bareme);
        const fin = mf != null && m0 != null ? (mf < m0 ? mf + 1440 : mf) : m0, milieu = m0 == null ? 720 : (m0 + fin) / 2;
        o.d = j + milieu - o.prevu / 2; o.f = o.d + o.prevu; o.sansHeure = m0 == null;
      }
      o.minutes = o.prevu;
      if (c) {
        const a = MC.minutes(c.debut), b = MC.minutes(c.fin);
        if (a != null && b != null) { o.d = j + a; o.f = j + (b <= a ? b + 1440 : b); o.minutes = o.f - o.d; o.debut = c.debut; o.fin = c.fin; }
        else if (c.minutes != null) { const mil = (o.d + o.f) / 2; if (p.genre === 'prestation') o.f = o.d + c.minutes; else { o.d = mil - c.minutes / 2; o.f = o.d + c.minutes; } o.minutes = c.minutes; }
        o.corrige = o.minutes !== o.prevu || !!o.debut; o.note = c.note || ''; o.par = c.par || '';
      }
      o.compte = o.minutes;
      return o;
    });
    base.doutes = T.doutes.filter(n => { const r = resoudre(n, connus); return !exclus.has(r.cle) && !gens.some(p => p.cle === r.cle || p.cle.split(' ')[0] === cleP(n)); });
    base.attendus = prevus; base.barres = BARRES.test(base.titre);
    out.push(base);
  }
  /* distance inconnue sur une ligne : celle d'une autre ligne du même client, à 3 jours près */
  for (const l of out) if (l.km == null && !PRODUITS.test(norm(l.titre.split('//')[0])) && l.personnes.concat(l.type === 'prestation' ? [] : [{}]).some(p => p.genre !== 'prestation')) {
    const o = out.find(m => m !== l && m.km != null && Math.abs(jourN(m.date) - jourN(l.date)) <= 3 && memeClient(m.x, l.x));
    if (!o) continue;
    l.km = o.km; l.kmBase = o.kmBase;
    for (const p of l.personnes) if (p.genre !== 'prestation') { const n = trajet(o.km, bareme), mil = (p.d + p.f) / 2; if (!p.corrige) { p.d = mil - n / 2; p.f = p.d + n; p.minutes = p.compte = n; } p.prevu = n; }
  }
  /* la ligne « LIV 17H DURAND 91 » et la ligne « **LIV 17H //DURAND// » parlent du même trajet : une seule fois */
  const parJour = new Map(); out.forEach(l => parJour.set(l.date, [...(parJour.get(l.date) || []), l]));
  const force = l => (l.x.livreur?.nom ? 2 : 0) + (l.type === 'prestation' ? 0 : 1);
  for (const jour of parJour.values()) {
    for (const l of jour) for (const p of l.personnes) if (p.genre !== 'prestation') {
      const o = jour.find(m => m !== l && memeClient(m.x, l.x) && m.personnes.some(q => q.cle === p.cle && q.genre === p.genre && !q.double) && !(p.corrige && !m.personnes.find(q => q.cle === p.cle && q.genre === p.genre).corrige) && (force(m) > force(l) || (force(m) === force(l) && jour.indexOf(m) < jour.indexOf(l)) || m.personnes.find(q => q.cle === p.cle && q.genre === p.genre).corrige));
      if (o) { p.double = true; p.compte = 0; }
    }
  }
  /* ce qui manque */
  for (const l of out) {
    const serie = parJour.get(l.date), presta = l.type === 'prestation', n = l.personnes.filter(p => !presta || !l.attendus || p.genre === 'prestation').length;
    /* « LIV DURAND 91 » et « **LIV //DURAND// » : un seul trajet, un seul nom à mettre */
    const paire = !presta && serie.find(m => m !== l && m.type === l.type && memeClient(m.x, l.x) && ((l.barres && !m.barres) || (!n && m.personnes.some(p => p.genre === l.type))));
    l.meme = !!paire && !l.personnes.some(p => !p.double);
    l.manque = l.sansObjet || l.meme || l.lieuSeul ? '' : !n ? (presta ? 'Le personnel n’est pas noté' : 'Le livreur n’est pas noté') : presta && l.attendus > n ? `Il manque ${l.attendus - n} nom${l.attendus - n > 1 ? 's' : ''} (${l.attendus} personnes prévues)` : '';
    if (l.manque && l.doutes.length) l.manque += ` · à confirmer : ${l.doutes.map(d => resoudre(d, connus).nom).join(', ')}`;
  }
  /* même personne, deux missions en même temps : le temps commun ne compte qu'une fois ; les durées corrigées à la main sont gardées entières */
  const parPers = new Map();
  for (const l of out) for (const p of l.personnes) if (!p.double) { if (!parPers.has(p.cle)) parPers.set(p.cle, { nom: p.nom, tel: p.tel, M: [] }); parPers.get(p.cle).M.push({ l, p }); }
  const personnes = [];
  for (const [cle, { nom, M }] of parPers) {
    const pris = [];
    M.sort((a, b) => !!b.p.corrige - !!a.p.corrige || a.p.d - b.p.d);
    for (const { p } of M) {
      if (!p.corrige) { let libre = [[p.d, p.f]]; for (const [a, b] of pris) libre = libre.flatMap(([c, d]) => b <= c || a >= d ? [[c, d]] : [[c, a], [b, d]].filter(([u, v]) => v > u)); p.compte = Math.round(libre.reduce((s, [a, b]) => s + b - a, 0)); }
      pris.push([p.d, p.f]);
    }
    const T = { cle, nom, total: 0, livraison: 0, recup: 0, prestation: 0, fait: 0, avenir: 0, missions: 0 };
    const jours = new Set();
    for (const { l, p } of M.filter(m => dedans(m.l))) { T.missions++; T.total += p.compte; T[p.genre] += p.compte; T[aujourdhui && l.date > aujourdhui ? 'avenir' : 'fait'] += p.compte; jours.add(l.date); }
    if (!T.missions) continue;
    T.jours = jours.size; personnes.push(T);
  }
  out = out.filter(dedans);
  personnes.sort((a, b) => b.total - a.total || a.nom.localeCompare(b.nom, 'fr'));
  out.sort((a, b) => (a.date + (a.heure || '99')).localeCompare(b.date + (b.heure || '99')));
  for (const l of out) { delete l.x; delete l.barres; for (const p of l.personnes) { delete p.d; delete p.f; } }
  return { lignes: out, personnes, manquants: out.filter(l => l.manque).length };
}

/* classeur Excel : une feuille de totaux, une feuille de détail */
const heureMoins = (h, n) => { const m = (MC.minutes(h) - n + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const jourFr = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const LIB = { prestation: 'Prestation', livraison: 'Livraison', recup: 'Récupération' };
function feuilles(r, { du, au, cle = '' }) {
  const dec = m => Math.round(m / 60 * 100) / 100, P = r.personnes.filter(p => !cle || p.cle === cle);
  const det = P.flatMap(p => r.lignes.flatMap(l => l.personnes.filter(q => q.cle === p.cle && !q.double).map(q => [p.nom, jourFr(l.date), LIB[q.genre], l.client, q.debut || (q.avance && MC.minutes(l.heure) != null ? heureMoins(l.heure, q.avance) : l.heure), q.fin || l.heureFin, q.genre === 'prestation' ? '' : l.km ?? '', dureeTxt(q.compte), dec(q.compte), q.corrige ? 'corrigé' + (q.note ? ' : ' + q.note : '') : ''])));
  return [
    { nom: 'Totaux', largeurs: [30, 14, 14, 16, 14, 14, 12], lignes: [['Personne', 'Livraisons', 'Récupérations', 'Prestations', 'Total', 'Total (décimal)', 'Jours'], ...P.map(p => [p.nom, dureeTxt(p.livraison), dureeTxt(p.recup), dureeTxt(p.prestation), dureeTxt(p.total), dec(p.total), p.jours]), [], [`Du ${jourFr(du)} au ${jourFr(au)}`]] },
    { nom: 'Détail', largeurs: [30, 30, 14, 34, 10, 10, 10, 12, 12, 40], lignes: [['Personne', 'Jour', 'Type', 'Client', 'Début', 'Fin', 'Km aller', 'Temps compté', 'Décimal', 'Correction'], ...det] },
  ];
}
module.exports = { BAREME, KM_DEPT, baremeNet, aller, trajet, lireDuree, dureeTxt, ouEstCe, kmDe, resoudre, lireTitre, cleP, idMission, calculer, feuilles };
