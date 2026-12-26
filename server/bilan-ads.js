'use strict';
/*
 * Bilan Google Ads (Jean-Luc, 2026-12-14) : « que tu ailles de toi-même chaque semaine sur Google Ads, que tu me sortes des
 * statistiques sur la semaine d'avant, le mois écoulé, le mois d'avant, et que tu me préviennes s'il y a des modifications,
 * si la campagne a été mal gérée par Grégoire […] avec toutes les comparaisons et les courbes ». Puis : « le bilan depuis
 * janvier 2026, une requête de date à date, des courbes par département, par campagne, et un comparatif de toutes les
 * campagnes (antillaises, libanaises, chinoises…) ».
 * - LECTURE SEULE : les chiffres viennent de Windsor.ai (déjà relié au compte Google Ads 335-417-7074), par son API
 *   https://connectors.windsor.ai/google_ads?api_key=… ; rien n'est jamais modifié dans Google Ads.
 * - Variables Railway : WINDSOR_API_KEY (obligatoire), WINDSOR_ADS_COMPTE (facultatif, ex. 335-417-7074).
 * - Les lignes « jour × campagne » sont gardées dans _adsCache/campagnes (historique depuis 2019), rafraîchies
 *   au plus toutes les 3 h sur les 40 derniers jours (Google corrige les conversions après coup).
 * - Chaque lundi à 7 h (heure de Paris), le bilan de la semaine lundi → dimanche est calculé, commenté par l'IA et gardé
 *   dans bilansAds/<lundi>. L'historique des modifications du compte (change_event, 30 jours chez Google) y est figé.
 * - Écran : Back-office › 🔒 Mon espace perso › « 📈 Bilan Google Ads » (admin seulement).
 */

const DEBUT_HISTO = '2019-01-01'; /* tout l'historique du compte (comparatif d'une année sur l'autre, Jean-Luc 2026-12-14) */
const BASE = 'https://connectors.windsor.ai/google_ads';
const CHAMPS_JOUR = ['date', 'campaign', 'campaign_id', 'campaign_status', 'clicks', 'impressions', 'spend', 'conversions'];
const CHAMPS_MODIFS = ['change_event_change_date_time', 'change_event_change_resource_type', 'change_event_resource_change_operation', 'change_event_user_email', 'change_event_changed_fields', 'change_event_client_type', 'change_event_campaign'];
const CHAMPS_GEO = ['date', 'city', 'region', 'clicks', 'spend', 'conversions'];
const RAFRAICHIR_MS = 3 * 3600e3;
const SEUIL_MOIS = 9000; /* € HT de pub par mois : charges fixes à l'équilibre (Jean-Luc, 2026-12-07) */

/* familles de campagnes, d'après leur nom (« [KLEEK] Search - Traiteur Antillais » → Antillais) */
const FAMILLES = [
  ['Antillais', /antill|cr[eé]ole/i], ['Anniversaire', /anniv/i], ['Entreprises', /entreprise|\bpro\b|s[eé]minaire|corporate/i],
  ['Libanais', /liban/i], ['Chinois', /chin|asiat/i], ['Indien', /indien|india/i], ['Népalais', /n[eé]pal/i], ['Africain', /afric/i],
  ['Couscous', /couscous/i], ['Paëlla', /pa[eë]lla/i], ['Italien', /ital/i], ['Japonais', /japon|sushi/i], ['Mariage', /mariage/i],
  ['Plateaux repas', /plateau/i], ['Petits-déjeuners', /d[eé]jeuner/i],
];
const famille = nom => (FAMILLES.find(([, re]) => re.test(String(nom || ''))) || ['Autres'])[0];

/* ---------- dates (chaînes AAAA-MM-JJ, calcul en UTC pour éviter les changements d'heure) ---------- */
const estJour = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
const ajJ = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const ecartJ = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const jourParis = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const heureParis = (t = Date.now()) => parseInt(new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', hour12: false, timeZone: 'Europe/Paris' }).format(new Date(t)), 10); /* « 06 h » → 6 */
const lundiDe = d => { const j = new Date(d + 'T00:00:00Z').getUTCDay(); return ajJ(d, -((j + 6) % 7)); };
const finMois = d => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const moisAvant = d => { const [y, m, j] = d.split('-').map(Number); const der = new Date(Date.UTC(y, m - 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 2, Math.min(j, der))).toISOString().slice(0, 10); };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const jourCourt = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const jourLong = d => `${+d.slice(8)} ${MOIS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const nomMois = k => `${MOIS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;

/* ---------- Windsor.ai ---------- */
function creerWindsor({ env = process.env, fetchImpl = globalThis.fetch, log = console } = {}) {
  const actif = () => !!String(env.WINDSOR_API_KEY || '').trim();
  async function lire(champs, du, au, { delaiMs = 180e3 } = {}) {
    if (!actif()) throw Object.assign(new Error('WINDSOR_API_KEY manquante'), { code: 'sans_cle' });
    const q = new URLSearchParams({ api_key: String(env.WINDSOR_API_KEY).trim(), fields: champs.join(','), date_from: du, date_to: au, _renderer: 'json' });
    if (env.WINDSOR_ADS_COMPTE) q.set('select_accounts', String(env.WINDSOR_ADS_COMPTE).replace(/\s/g, ''));
    let r;
    try { r = await fetchImpl(BASE + '?' + q, { signal: AbortSignal.timeout(delaiMs) }); }
    catch (e) { log.error?.('[bilan ads] Windsor injoignable', e.message); throw Object.assign(new Error('Windsor.ai ne répond pas : ' + e.message), { code: 'windsor' }); }
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch { j = null; }
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Clé Windsor.ai refusée (' + r.status + ').'), { code: 'cle' });
    if (!r.ok || !j) throw Object.assign(new Error('Windsor.ai a répondu ' + r.status + ' : ' + String(t).slice(0, 200)), { code: 'windsor' });
    if (j.error || j.detail) throw Object.assign(new Error('Windsor.ai : ' + String(j.error || j.detail).slice(0, 200)), { code: 'windsor' });
    /* limite d'historique ou de quota : Windsor renvoie 200 avec une seule ligne « vide » */
    return (j.data || []).filter(x => x && typeof x === 'object' && Object.values(x).some(v => v != null && v !== ''));
  }
  return { actif, lire };
}

/* ---------- lignes jour × campagne ---------- */
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const ligneJour = x => ({ d: String(x.date || '').slice(0, 10), id: String(x.campaign_id || x.campaign || ''), c: String(x.campaign || '').trim() || 'Sans nom', st: String(x.campaign_status || ''), cl: num(x.clicks), im: num(x.impressions), sp: Math.round(num(x.spend) * 100) / 100, cv: Math.round(num(x.conversions) * 100) / 100 });

function creerCache({ store, windsor, log = console, maintenant = () => Date.now() }) {
  let memo = null, enCours = null;
  async function charger() { if (!memo) memo = await store.get('_adsCache/campagnes'); return memo; }
  async function rafraichir({ force = false, ageMax = RAFRAICHIR_MS } = {}) {
    if (enCours) return enCours;
    enCours = (async () => {
      const c = await charger(), auj = jourParis(maintenant());
      if (!c || !c.rows || (c.debut || '9') > DEBUT_HISTO) {
        const rows = (await windsor.lire(CHAMPS_JOUR, DEBUT_HISTO, auj)).map(ligneJour).filter(r => estJour(r.d));
        memo = { debut: DEBUT_HISTO, maj: maintenant(), rows };
      } else if (force || maintenant() - (c.maj || 0) > ageMax) {
        const du = ajJ(auj, -40);
        const neuves = (await windsor.lire(CHAMPS_JOUR, du, auj)).map(ligneJour).filter(r => estJour(r.d));
        memo = { ...c, maj: maintenant(), rows: c.rows.filter(r => r.d < du).concat(neuves) };
      } else return c;
      memo.rows.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
      await store.set('_adsCache/campagnes', memo);
      log.log?.(`[bilan ads] ${memo.rows.length} lignes jour × campagne`);
      return memo;
    })().finally(() => { enCours = null; });
    return enCours;
  }
  async function lignes({ force = false, ageMax } = {}) {
    try { return (await rafraichir({ force, ageMax })).rows; }
    catch (e) { const c = await charger(); if (c?.rows?.length && e.code !== 'sans_cle') { log.error?.('[bilan ads] données de la veille gardées :', e.message); return c.rows; } throw e; }
  }
  return { lignes, rafraichir, etat: async () => { const c = await charger(); return c ? { maj: c.maj, n: c.rows?.length || 0, premier: c.rows?.[0]?.d || null } : null; } };
}

/* ---------- calculs ---------- */
const vide = () => ({ sp: 0, cl: 0, im: 0, cv: 0 });
function ajoute(t, r) { t.sp += r.sp; t.cl += r.cl; t.im += r.im; t.cv += r.cv; return t; }
function fin(t) {
  const sp = Math.round(t.sp * 100) / 100, cv = Math.round(t.cv * 10) / 10;
  return { sp, cl: t.cl, im: t.im, cv, cpa: cv >= 0.5 ? Math.round(sp / cv * 100) / 100 : null, ctr: t.im ? Math.round(t.cl / t.im * 1000) / 10 : null, cpc: t.cl ? Math.round(sp / t.cl * 100) / 100 : null };
}
const entre = (rows, du, au) => rows.filter(r => r.d >= du && r.d <= au);
const total = rows => fin(rows.reduce(ajoute, vide()));
const evol = (a, b) => (a == null || b == null || !b) ? null : Math.round((a - b) / b * 1000) / 10;

function granularite(du, au) { const n = ecartJ(du, au) + 1; return n <= 62 ? 'jour' : n <= 400 ? 'semaine' : 'mois'; }
function seaux(du, au, g) {
  const L = [];
  if (g === 'jour') for (let d = du; d <= au; d = ajJ(d, 1)) L.push({ k: d, du: d, au: d, label: jourCourt(d) });
  else if (g === 'semaine') for (let d = lundiDe(du); d <= au; d = ajJ(d, 7)) L.push({ k: d, du: d < du ? du : d, au: ajJ(d, 6) > au ? au : ajJ(d, 6), label: 'semaine du ' + jourCourt(d) });
  else for (let d = du.slice(0, 8) + '01'; d <= au; d = ajJ(finMois(d), 1)) L.push({ k: d.slice(0, 7), du: d < du ? du : d, au: finMois(d) > au ? au : finMois(d), label: nomMois(d) });
  /* première et dernière semaine (ou mois) souvent coupées par les dates choisies : on le dit dans l'info-bulle */
  if (g !== 'jour') for (const x of L) { const plein = g === 'semaine' ? 7 : +finMois(x.du).slice(8); if (ecartJ(x.du, x.au) + 1 < plein) x.label += ` (incomplète : ${ecartJ(x.du, x.au) + 1} j)`; }
  return L;
}
const cleSeau = (d, g) => g === 'jour' ? d : g === 'semaine' ? lundiDe(d) : d.slice(0, 7);
function serie(rows, S, g) {
  const m = new Map(S.map(s => [s.k, vide()]));
  for (const r of rows) { const t = m.get(cleSeau(r.d, g)); if (t) ajoute(t, r); }
  return S.map(s => ({ k: s.k, du: s.du, au: s.au, label: s.label, ...fin(m.get(s.k)) }));
}
/* dernier nom et dernier statut connus de chaque campagne */
function campagnesConnues(rows) {
  const m = new Map();
  for (const r of rows) { const p = m.get(r.id); if (!p || r.d >= p.dernier) m.set(r.id, { id: r.id, nom: r.c, statut: r.st, dernier: r.d, premier: p ? p.premier : r.d }); }
  return m;
}
function parCampagne(rows, prevRows, connues) {
  const m = new Map();
  for (const r of rows) ajoute(m.get(r.id) || m.set(r.id, vide()).get(r.id), r);
  const p = new Map();
  for (const r of prevRows) ajoute(p.get(r.id) || p.set(r.id, vide()).get(r.id), r);
  return [...m.keys()].map(id => { const k = connues.get(id) || { nom: id }; const t = fin(m.get(id)); const pr = p.has(id) ? fin(p.get(id)) : null; return { id, nom: k.nom, famille: famille(k.nom), statut: k.statut || '', premier: k.premier, dernier: k.dernier, ...t, prev: pr }; })
    .sort((a, b) => b.sp - a.sp);
}
function parFamille(rows, prevRows, S, g, connues, max = 8) {
  const nomDe = id => famille(connues.get(id)?.nom);
  const tot = new Map();
  for (const r of rows) ajoute(tot.get(nomDe(r.id)) || tot.set(nomDe(r.id), vide()).get(nomDe(r.id)), r);
  let ordre = [...tot.entries()].sort((a, b) => b[1].sp - a[1].sp).map(e => e[0]);
  /* 8 couleurs au plus (règle des graphiques) : au-delà, les plus petites vont dans « Autres » */
  const garde = ordre.length > max ? ordre.filter(f => f !== 'Autres').slice(0, max - 1) : ordre;
  const fam = id => { const f = nomDe(id); return garde.includes(f) ? f : 'Autres'; };
  if (ordre.length > max) ordre = [...garde, 'Autres'];
  return ordre.map(f => {
    const mine = rows.filter(r => fam(r.id) === f), avant = prevRows.filter(r => fam(r.id) === f);
    return { famille: f, ...total(mine), prev: avant.length ? total(avant) : null, serie: serie(mine, S, g).map(s => ({ k: s.k, sp: s.sp, cv: s.cv, cpa: s.cpa })) };
  });
}

/* rapport de date à date (écran « De date à date ») */
function rapportPeriode(toutes, du, au, { geo = null } = {}) {
  const n = ecartJ(du, au) + 1, pdu = ajJ(du, -n), pau = ajJ(du, -1);
  const rows = entre(toutes, du, au), prevRows = entre(toutes, pdu, pau);
  const g = granularite(du, au), S = seaux(du, au, g), connues = campagnesConnues(toutes);
  return {
    du, au, jours: n, granularite: g, precedente: { du: pdu, au: pau },
    total: total(rows), prev: prevRows.length ? total(prevRows) : null,
    serie: serie(rows, S, g),
    familles: parFamille(rows, prevRows, S, g, connues),
    campagnes: parCampagne(rows, prevRows, connues),
    departements: geo ? rapportGeo(geo, S, g) : null,
  };
}

/* ---------- comparatif d'une année sur l'autre (Jean-Luc, 2026-12-14) ----------
   « si on tape le mois de novembre 2026, on pourra voir ce qui s'est passé en novembre 2025, 2024, 2023 ».
   type mois : AAAA-MM ; type semaine : n'importe quel jour → sa semaine (lundi → dimanche), comparée à la même semaine
   (même numéro) des années d'avant. Période en cours : seulement les jours déjà passés, et les mêmes jours les autres années. */
const lundiSemaine1 = y => lundiDe(ajJ(`${y}-01-04`, 0));
function numSemaine(d) { const l = lundiDe(d), j = ajJ(l, 3), y = +j.slice(0, 4); return { y, n: Math.floor(ecartJ(lundiSemaine1(y), l) / 7) + 1 }; }
function periodesAnnees(type, ref, { hier, premier = DEBUT_HISTO } = {}) {
  const L = [];
  if (type === 'semaine') {
    const { y, n } = numSemaine(ref);
    const du0 = ajJ(lundiSemaine1(y), (n - 1) * 7);
    const nbJ = hier && hier < ajJ(du0, 6) ? Math.max(0, ecartJ(du0, hier) + 1) : 7;
    for (let a = y; a >= +premier.slice(0, 4); a--) {
      const du = ajJ(lundiSemaine1(a), (n - 1) * 7);
      if (numSemaine(du).n !== n) continue; /* semaine 53 absente certaines années */
      L.push({ annee: a, du, au: ajJ(du, Math.max(nbJ, 1) - 1), titre: `Semaine ${n} de ${a} (${jourCourt(du)} → ${jourCourt(ajJ(du, 6))})`, partiel: nbJ < 7 });
    }
    return { type, titre: `Semaine ${n}`, nbJ, periodes: L };
  }
  if (type === 'trimestre' || type === 'annee') {
    /* trimestre « 2026-T4 » ou année « 2026 » ; en cours : coupé au même jour de l'année les autres années */
    const mt = /^(\d{4})(?:-T([1-4]))?$/.exec(ref) || [null, (hier || '2026').slice(0, 4), String(Math.floor((+(hier || '2026-01').slice(5, 7) - 1) / 3) + 1)];
    const y = +mt[1], t = type === 'annee' ? 0 : +(mt[2] || 1);
    const m1 = type === 'annee' ? '01' : String((t - 1) * 3 + 1).padStart(2, '0'), m3 = type === 'annee' ? '12' : String(t * 3).padStart(2, '0');
    const finRef = finMois(`${y}-${m3}-01`);
    const md = hier && hier < finRef && hier >= `${y}-${m1}-01` ? hier.slice(5) : null;
    for (let a = y; a >= +premier.slice(0, 4); a--) {
      const du = `${a}-${m1}-01`, fin = finMois(`${a}-${m3}-01`);
      const au = md ? (md === '02-29' && a % 4 ? `${a}-02-28` : `${a}-${md}`) : fin;
      L.push({ annee: a, du, au, titre: (type === 'annee' ? `Année ${a}` : `${t}e trimestre ${a}`.replace(/^1e/, '1er')) + (md ? ` (jusqu’au ${jourCourt(au)})` : ''), partiel: !!md });
    }
    return { type, titre: type === 'annee' ? 'L’année entière' : `${t === 1 ? '1er' : t + 'e'} trimestre (${MOIS[+m1 - 1]} → ${MOIS[+m3 - 1]})`, periodes: L };
  }
  const m = /^(\d{4})-(\d\d)$/.exec(ref) || /^(\d{4})-(\d\d)/.exec(hier || '');
  const y = +m[1], mo = m[2];
  const finRef = finMois(`${y}-${mo}-01`);
  const jMax = hier && hier < finRef && hier >= `${y}-${mo}-01` ? +hier.slice(8) : null;
  for (let a = y; a >= +premier.slice(0, 4); a--) {
    const du = `${a}-${mo}-01`, fm = finMois(du);
    const au = jMax ? `${a}-${mo}-${String(Math.min(jMax, +fm.slice(8))).padStart(2, '0')}` : fm;
    L.push({ annee: a, du, au, titre: `${nomMois(du)}${jMax ? ` (1 → ${jMax})` : ''}`, partiel: !!jMax });
  }
  return { type: 'mois', titre: MOIS[+mo - 1], jMax, periodes: L };
}
/* référence propre à chaque choix (sinon : la période en cours) */
function refAnnees(type, ref, hier) {
  ref = String(ref || '');
  if (type === 'semaine') return estJour(ref) ? ref : hier;
  if (type === 'annee') return /^\d{4}$/.test(ref) ? ref : hier.slice(0, 4);
  if (type === 'trimestre') return /^\d{4}-T[1-4]$/.test(ref) ? ref : `${hier.slice(0, 4)}-T${Math.floor((+hier.slice(5, 7) - 1) / 3) + 1}`;
  return /^\d{4}-\d\d$/.test(ref) ? ref : hier.slice(0, 7);
}
function comparatifAnnees(toutes, type, ref, { hier } = {}) {
  const premier = toutes[0]?.d || DEBUT_HISTO;
  const P = periodesAnnees(type, ref, { hier, premier });
  const connues = campagnesConnues(toutes);
  const periodes = P.periodes.map(p => {
    const rows = entre(toutes, p.du, p.au);
    const t = total(rows);
    /* courbe jour par jour, cumulée (on voit l'année « en avance » ou « en retard ») */
    const jours = [];
    let cum = vide();
    for (let d = p.du, i = 0; d <= p.au; d = ajJ(d, 1), i++) { for (const r of rows) if (r.d === d) ajoute(cum, r); jours.push({ i, d, ...fin({ ...cum }) }); }
    const fam = new Map();
    for (const r of rows) { const f = famille(connues.get(r.id)?.nom); ajoute(fam.get(f) || fam.set(f, vide()).get(f), r); }
    return { ...p, ...t, actif: rows.length > 0, jours, familles: [...fam.entries()].map(([f, x]) => ({ famille: f, ...fin(x) })).sort((a, b) => b.sp - a.sp) };
  }).filter((p, i, L) => i === 0 || p.actif || L.slice(i).some(x => x.actif)); /* pas d'années vides avant le tout premier jour de pub */
  return { type: P.type, titre: P.titre, partiel: !!periodes[0]?.partiel, premier, periodes };
}

/* ---------- départements (zone de la personne qui a cliqué) ---------- */
/* Google donne la ville de la personne (« Chanteloup-les-Vignes ») : on retrouve son département avec
   data/communes-departements.json (communes d'Île-de-France + villes de 10 000 habitants et plus, base officielle Etalab) */
let COMMUNES = null;
const sansAccents = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function departementDe(ville, region) {
  if (!COMMUNES) { try { COMMUNES = require('../data/communes-departements.json'); } catch { COMMUNES = { communes: {}, departements: {} }; } }
  const code = COMMUNES.communes[sansAccents(ville)];
  if (code) return `${COMMUNES.departements[code] || 'Département'} (${code})`;
  if (/palaiseau|essonne|evry|etampes/i.test(region)) return 'Essonne (91)';
  if (/ile.de.france/i.test(sansAccents(region))) return 'Île-de-France (autre)';
  return ville || region ? 'Hors Île-de-France' : 'Non précisé';
}
function rapportGeo(geoRows, S, g, max = 8) {
  const tot = new Map();
  for (const r of geoRows) ajoute(tot.get(r.dep) || tot.set(r.dep, vide()).get(r.dep), r);
  const liste = [...tot.entries()].map(([dep, t]) => ({ dep, ...fin(t) })).sort((a, b) => b.cv - a.cv || b.sp - a.sp);
  const top = liste.filter(x => x.dep !== 'Non précisé').slice(0, Math.min(max - 1, 6)).map(x => x.dep);
  return {
    liste,
    courbes: top.map(dep => ({ dep, serie: serie(geoRows.filter(r => r.dep === dep), S, g).map(s => ({ k: s.k, cv: s.cv, sp: s.sp })) })),
  };
}
const ligneGeo = x => ({ d: String(x.date || '').slice(0, 10), dep: departementDe(x.city, x.region), cl: num(x.clicks), im: 0, sp: num(x.spend), cv: num(x.conversions) });

/* ---------- historique des modifications du compte ---------- */
const QUI_GREGOIRE = /gr[eé]goire|boni[ec]k?|kleek/i;
function quiFait(ev) {
  const mail = String(ev.change_event_user_email || ''), client = String(ev.change_event_client_type || '');
  if (/RECOMMENDATION/i.test(client) || /recommendation|auto-apply/i.test(mail)) return { qui: 'Google tout seul (recommandations appliquées automatiquement)', type: 'google' };
  if (/INTERNAL_TOOL|GOOGLE_ADS_AUTOMATED_RULE|SCRIPT/i.test(client) && !mail) return { qui: 'Règle ou script automatique', type: 'auto' };
  if (QUI_GREGOIRE.test(mail)) return { qui: 'Grégoire (KLEEK)', type: 'gregoire', mail };
  return { qui: mail || 'Inconnu', type: 'autre', mail };
}
const OBJETS = { CAMPAIGN: 'Campagne', CAMPAIGN_BUDGET: 'Budget', AD_GROUP: 'Groupe d’annonces', AD_GROUP_AD: 'Annonce', AD: 'Annonce', AD_GROUP_CRITERION: 'Mots-clés', CAMPAIGN_CRITERION: 'Ciblage de la campagne', CAMPAIGN_ASSET: 'Éléments (extensions)', AD_GROUP_ASSET: 'Éléments (extensions)', ASSET: 'Élément (texte, image)', ASSET_GROUP: 'Groupe d’éléments (PMax)', ASSET_GROUP_ASSET: 'Élément PMax', CUSTOMER_ASSET: 'Éléments du compte', AD_GROUP_BID_MODIFIER: 'Ajustement d’enchère', CONVERSION_ACTION: 'Suivi des conversions', SHARED_SET: 'Liste partagée', CAMPAIGN_SHARED_SET: 'Liste partagée' };
function traduire(ev) {
  const type = String(ev.change_event_change_resource_type || ''), op = String(ev.change_event_resource_change_operation || ''), ch = String(ev.change_event_changed_fields || '');
  const has = re => re.test(ch);
  let quoi, important = false;
  if (type === 'CONVERSION_ACTION') { quoi = op === 'CREATE' ? 'Nouvelle action de conversion créée' : op === 'REMOVE' ? 'Action de conversion supprimée' : 'Réglage du suivi des conversions modifié'; important = true; }
  else if (type === 'CAMPAIGN_BUDGET') { quoi = op === 'CREATE' ? 'Nouveau budget créé' : 'Budget quotidien modifié'; important = true; }
  else if (type === 'CAMPAIGN' && op === 'CREATE') { quoi = 'Nouvelle campagne créée'; important = true; }
  else if (type === 'CAMPAIGN' && op === 'REMOVE') { quoi = 'Campagne supprimée'; important = true; }
  else if (type === 'CAMPAIGN' && has(/(^|,)status(,|$)/)) { quoi = 'Campagne activée ou mise en pause'; important = true; }
  else if (type === 'CAMPAIGN' && has(/targetRoas|targetCpa|maximize|targetSpend|biddingStrategy|manualCpc/i)) { quoi = 'Stratégie d’enchères modifiée (objectif de coût ou de rentabilité)'; important = true; }
  else if (type === 'CAMPAIGN' && has(/geoTarget/)) quoi = 'Ciblage géographique modifié';
  else if (type === 'CAMPAIGN' && has(/campaignBudget/)) quoi = 'Budget de la campagne changé';
  else if (type === 'CAMPAIGN' && has(/networkSettings/)) quoi = 'Réseaux de diffusion modifiés';
  else if (type === 'CAMPAIGN' && has(/finalUrlSuffix|trackingUrlTemplate/)) quoi = 'Suivi des liens (paramètres d’adresse) modifié';
  else if (type === 'CAMPAIGN_CRITERION' && has(/adSchedule/)) quoi = 'Horaires de diffusion modifiés';
  else if (type === 'CAMPAIGN_CRITERION' && has(/location|proximity/)) quoi = 'Zones ciblées modifiées';
  else if (type === 'CAMPAIGN_CRITERION' && has(/negative/)) quoi = op === 'REMOVE' ? 'Exclusion retirée' : 'Exclusion ajoutée (mots-clés négatifs, zones…)';
  else if (type === 'AD_GROUP_CRITERION' && has(/keyword/)) quoi = op === 'REMOVE' ? 'Mot-clé retiré' : op === 'CREATE' ? 'Mot-clé ajouté' : 'Mot-clé modifié';
  else if (type === 'AD_GROUP_CRITERION' && has(/(^|,)status(,|$)/)) quoi = 'Mot-clé activé ou mis en pause';
  else if (type === 'AD_GROUP' && has(/(^|,)status(,|$)/)) quoi = op === 'CREATE' ? 'Groupe d’annonces créé' : 'Groupe d’annonces activé ou mis en pause';
  else if (type === 'AD_GROUP' && op === 'CREATE') quoi = 'Groupe d’annonces créé';
  else if ((type === 'AD' || type === 'AD_GROUP_AD') && has(/finalUrls/)) { quoi = 'Annonce modifiée (textes et page d’arrivée)'; }
  else if (type === 'AD' || type === 'AD_GROUP_AD') quoi = op === 'CREATE' ? 'Nouvelle annonce' : op === 'REMOVE' ? 'Annonce supprimée' : 'Annonce modifiée';
  else quoi = `${OBJETS[type] || type.toLowerCase().replace(/_/g, ' ')} : ${op === 'CREATE' ? 'ajout' : op === 'REMOVE' ? 'suppression' : 'modification'}`;
  return { quoi, important };
}
const idCampagne = v => { const m = /campaigns\/(\d+)/.exec(String(v || '')); return m ? m[1] : ''; };
function modifications(evs, connues) {
  return evs.map(ev => {
    const at = String(ev.change_event_change_date_time || '').slice(0, 19).replace(' ', 'T');
    const id = idCampagne(ev.change_event_campaign);
    return { at, ...quiFait(ev), ...traduire(ev), campagne: id ? (connues.get(id)?.nom || 'Campagne ' + id) : '', objet: String(ev.change_event_change_resource_type || ''), champs: String(ev.change_event_changed_fields || '').slice(0, 300) };
  }).filter(m => m.at).sort((a, b) => a.at < b.at ? 1 : -1);
}
/* regroupe les lignes identiques (même jour, même personne, même campagne, même action) : « Mot-clé ajouté ×12 » */
function resumeModifs(L) {
  const m = new Map();
  for (const x of L) { const k = [x.at.slice(0, 10), x.qui, x.campagne, x.quoi].join('|'); const p = m.get(k); if (p) p.n++; else m.set(k, { ...x, jour: x.at.slice(0, 10), n: 1 }); }
  return [...m.values()];
}

/* ---------- points de vigilance ---------- */
const eur = n => n == null ? '—' : (Math.round(n) === n || n >= 100 ? Math.round(n).toLocaleString('fr-FR') : n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + ' €';
function vigilance({ sem, prev, campagnes, modifs, mois, campagnesPrev4 }) {
  const A = [];
  const add = (niveau, titre, texte) => A.push({ niveau, titre, texte });
  const google = modifs.filter(m => m.type === 'google');
  if (google.length) add('rouge', 'Google a modifié la campagne tout seul', `${google.length} changement${google.length > 1 ? 's' : ''} fait${google.length > 1 ? 's' : ''} par « l’application automatique des recommandations » (${[...new Set(google.map(g => g.quoi))].slice(0, 3).join(', ')}). Un gestionnaire sérieux la coupe : demandez à Grégoire de la désactiver (Recommandations › Application automatique).`);
  const conv = modifs.filter(m => m.objet === 'CONVERSION_ACTION');
  if (conv.length) add('rouge', 'Le suivi des conversions a été touché', `${conv.length} changement${conv.length > 1 ? 's' : ''} sur les actions de conversion (par ${[...new Set(conv.map(c => c.qui))].join(', ')}). Les chiffres de demandes peuvent changer d’une semaine à l’autre : demandez ce qui a été fait et pourquoi.`);
  const greg = modifs.filter(m => m.type === 'gregoire');
  if (!greg.length) add('orange', 'Aucune intervention de Grégoire cette semaine', 'Aucune modification faite par Grégoire n’apparaît dans le compte du lundi au dimanche. Une campagne suivie est retouchée au moins une fois par semaine (termes de recherche, exclusions, budgets).');
  const autres = modifs.filter(m => m.type === 'autre');
  if (autres.length) add('info', 'Modifications faites par une autre personne', `${[...new Set(autres.map(a => a.qui))].join(', ')} : ${autres.length} changement${autres.length > 1 ? 's' : ''}. Vérifiez que c’était voulu.`);
  if (sem.cpa != null && prev?.cpa != null && sem.cv >= 3) {
    const e = evol(sem.cpa, prev.cpa);
    if (e >= 40) add('rouge', 'Le coût d’une demande de devis s’envole', `${eur(sem.cpa)} par demande contre ${eur(prev.cpa)} la semaine d’avant (+${e} %).`);
    else if (e >= 20) add('orange', 'Le coût d’une demande de devis augmente', `${eur(sem.cpa)} par demande contre ${eur(prev.cpa)} la semaine d’avant (+${e} %).`);
    else if (e <= -15) add('vert', 'Le coût d’une demande baisse', `${eur(sem.cpa)} par demande contre ${eur(prev.cpa)} la semaine d’avant (${e} %).`);
  }
  if (prev && prev.cv >= 4 && sem.cv <= prev.cv * 0.75 && sem.sp >= prev.sp * 0.9) add('orange', 'Moins de demandes pour le même budget', `${sem.cv} demandes contre ${prev.cv} la semaine d’avant, pour ${eur(sem.sp)} dépensés (${eur(prev.sp)} avant).`);
  if (sem.sp === 0 && (prev?.sp || 0) > 0) add('rouge', 'Plus aucune dépense cette semaine', 'Les annonces ne sont plus diffusées (campagnes en pause, paiement refusé ou compte suspendu ?). À vérifier tout de suite.');
  const moyenne = sem.cpa;
  for (const c of campagnes) {
    if (c.sp >= 80 && c.cv < 0.5) add('rouge', `« ${c.nom} » dépense sans rien rapporter`, `${eur(c.sp)} dépensés cette semaine, aucune demande de devis.`);
    else if (moyenne && c.cpa && c.sp >= 100 && c.cpa >= moyenne * 2) add('orange', `« ${c.nom} » coûte très cher par demande`, `${eur(c.cpa)} par demande, plus de deux fois la moyenne du compte (${eur(moyenne)}).`);
  }
  /* campagne arrêtée alors qu'elle rapportait bien les 4 semaines d'avant */
  for (const c of campagnesPrev4 || []) {
    if (c.cv >= 3 && moyenne && c.cpa && c.cpa <= moyenne && !campagnes.some(x => x.id === c.id && x.sp > 0)) add('rouge', `« ${c.nom} » s’est arrêtée alors qu’elle rapportait`, `Sur les 4 semaines d’avant : ${c.cv} demandes à ${eur(c.cpa)} l’une. Plus aucune dépense cette semaine.`);
  }
  if (sem.ctr != null && prev?.ctr != null && prev.im > 1000 && sem.ctr <= prev.ctr * 0.75) add('orange', 'Les annonces sont moins cliquées', `${String(sem.ctr).replace('.', ',')} % de clics contre ${String(prev.ctr).replace('.', ',')} % la semaine d’avant : annonces moins attirantes ou mots-clés moins bien choisis.`);
  if (mois) {
    const proj = mois.jours ? Math.round(mois.total.sp / mois.jours * mois.joursMois) : 0;
    if (proj) add('info', 'Rythme du mois', `À ce rythme, environ ${eur(proj)} HT de publicité sur le mois (repère d’équilibre de vos charges fixes : ${eur(SEUIL_MOIS)}).`);
  }
  const ordre = { rouge: 0, orange: 1, info: 2, vert: 3 };
  return A.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]);
}

/* ---------- le bilan de la semaine ---------- */
/* lundi = lundi du bilan (jour où il est fait) ; la semaine étudiée va du lundi d'avant au dimanche */
function construireBilan(toutes, evs, lundi, { geo = null } = {}) {
  const du = ajJ(lundi, -7), au = ajJ(lundi, -1);
  const pdu = ajJ(du, -7), pau = ajJ(du, -1);
  const connues = campagnesConnues(toutes);
  const rows = entre(toutes, du, au), prevRows = entre(toutes, pdu, pau);
  const sem = total(rows), prev = total(prevRows);
  const m1 = au.slice(0, 8) + '01';
  const moisEnCours = { du: m1, au, total: total(entre(toutes, m1, au)), jours: ecartJ(m1, au) + 1, joursMois: +finMois(au).slice(8) };
  const mp1 = moisAvant(m1), mpAu = moisAvant(au) > finMois(mp1) ? finMois(mp1) : moisAvant(au);
  moisEnCours.prev = { du: mp1, au: mpAu, total: total(entre(toutes, mp1, mpAu)) };
  const moisPrec = { du: mp1, au: finMois(mp1), total: total(entre(toutes, mp1, finMois(mp1))) };
  const mpp1 = moisAvant(mp1);
  moisPrec.prev = { du: mpp1, au: finMois(mpp1), total: total(entre(toutes, mpp1, finMois(mpp1))) };
  const S12 = seaux(ajJ(du, -77), au, 'semaine');
  const r12 = entre(toutes, ajJ(du, -77), au);
  const campagnes = parCampagne(rows, prevRows, connues);
  const prev4 = parCampagne(entre(toutes, ajJ(du, -28), pau), [], connues);
  const modifs = modifications(evs.filter(e => { const j = String(e.change_event_change_date_time || '').slice(0, 10); return j >= du && j <= au; }), connues);
  const parQui = {};
  for (const m of modifs) parQui[m.qui] = (parQui[m.qui] || 0) + 1;
  return {
    lundi, du, au, prevDu: pdu, prevAu: pau, faitLe: new Date().toISOString(),
    semaine: sem, semainePrec: prev, moisEnCours, moisPrec,
    serie12: serie(r12, S12, 'semaine'),
    familles: parFamille(r12, [], S12, 'semaine', connues).map(f => {
      const s = f.serie.slice(-1)[0], p = f.serie.slice(-2)[0];
      return { ...f, sem: s, semPrec: p };
    }),
    campagnes,
    modifications: resumeModifs(modifs),
    nbModifs: modifs.length, parQui,
    vigilance: vigilance({ sem, prev, campagnes, modifs, mois: moisEnCours, campagnesPrev4: prev4 }),
    departements: geo ? rapportGeo(geo.filter(r => r.d >= du && r.d <= au), seaux(du, au, 'jour'), 'jour').liste.slice(0, 15) : null,
  };
}

/* ---------- le commentaire de l'IA ---------- */
function promptCommentaire(b) {
  const court = x => x && { depense: x.sp, demandes: x.cv, coutParDemande: x.cpa, clics: x.cl, tauxDeClic: x.ctr };
  const donnees = {
    semaine: { du: b.du, au: b.au, ...court(b.semaine) }, semaineDAvant: court(b.semainePrec),
    moisEnCours: { du: b.moisEnCours.du, au: b.moisEnCours.au, ...court(b.moisEnCours.total), memePeriodeMoisDAvant: court(b.moisEnCours.prev.total) },
    moisDernier: { mois: nomMois(b.moisPrec.du), ...court(b.moisPrec.total), moisEncoreAvant: court(b.moisPrec.prev.total) },
    douzeSemaines: b.serie12.map(s => ({ semaine: s.k, depense: s.sp, demandes: s.cv, coutParDemande: s.cpa })),
    campagnes: b.campagnes.slice(0, 14).map(c => ({ nom: c.nom, statut: c.statut, depense: c.sp, demandes: c.cv, coutParDemande: c.cpa, semaineDAvant: c.prev && { depense: c.prev.sp, demandes: c.prev.cv } })),
    modificationsDeLaSemaine: { total: b.nbModifs, parPersonne: b.parQui, principales: b.modifications.filter(m => m.important).slice(0, 25).map(m => ({ jour: m.jour, qui: m.qui, quoi: m.quoi, campagne: m.campagne, fois: m.n })) },
    pointsDeVigilance: b.vigilance.map(v => v.titre + ' : ' + v.texte),
  };
  return `Tu es le conseiller publicité de Jean-Luc, patron de Magnolia Traiteur (traiteur événementiel en Île-de-France). Sa campagne Google Ads est gérée par un indépendant, Grégoire (agence KLEEK), payé 700 € HT par mois. Jean-Luc n'est pas un spécialiste : il veut savoir en deux minutes si sa campagne progresse ou recule, et si Grégoire fait bien son travail.

Voici les chiffres de Google Ads (montants en euros HT ; « demandes » = conversions comptées par Google, surtout des demandes de devis) :
${JSON.stringify(donnees)}

Écris le commentaire du bilan de la semaine, en français simple, sans jargon (si tu utilises un mot technique, explique-le entre parenthèses), en 6 à 10 phrases courtes réparties en 3 petits paragraphes :
1. Le verdict : la campagne progresse, stagne ou recule, avec les 2 ou 3 chiffres qui le montrent (semaine, mois en cours comparé à la même période du mois d'avant).
2. Ce qui marche et ce qui coûte trop cher (nomme les campagnes).
3. Le travail de Grégoire : ce qu'il a changé cette semaine, si c'était utile, et ce qui manque. Termine par 1 ou 2 choses concrètes que Jean-Luc peut lui demander.
Ne mets ni titre, ni liste à puces, ni astérisques. N'invente aucun chiffre : utilise seulement ceux fournis. Arrondis les euros à l'unité.`;
}

/* ---------- l'avis de Claude sur les statistiques (Jean-Luc, 2026-12-14) ----------
   « une case où tu me donnes ton avis : quelle est la meilleure année, est-ce qu'il y a eu une évolution, tu compares
   toujours l'année en cours pour me dire si c'est la meilleure année ou si on est moins bien que 2023 pour telle raison ». */
/* chaque année : l'année entière, et du 1er janvier au même jour que « hier » (pour comparer l'année en cours à égalité) */
function anneesEnContexte(toutes, hier) {
  if (!toutes.length) return [];
  const y0 = +toutes[0].d.slice(0, 4), yN = +hier.slice(0, 4), md = hier.slice(5);
  const L = [];
  for (let a = yN; a >= y0; a--) {
    const fin = md === '02-29' && a % 4 ? `${a}-02-28` : `${a}-${md}`;
    const entier = total(entre(toutes, `${a}-01-01`, `${a}-12-31`)), memeDate = total(entre(toutes, `${a}-01-01`, fin));
    L.push({ annee: a, anneeEntiere: a === yN ? 'en cours' : court(entier), du1erJanvierAu: jourLong(fin), aLaMemeDate: court(memeDate) });
  }
  return L;
}
const court = x => x && { depenseHT: x.sp, demandes: x.cv, coutParDemande: x.cpa, clics: x.cl, tauxDeClic: x.ctr };
function promptAvis({ onglet, donnees, hier }) {
  return `Tu es le conseiller publicité de Jean-Luc, patron de Magnolia Traiteur (traiteur événementiel en Île-de-France). Sa campagne Google Ads est gérée par un indépendant, Grégoire (agence KLEEK), depuis 2026. Jean-Luc n'est pas un spécialiste et veut ton avis franc sur ses statistiques. Nous sommes le ${jourLong(ajJ(hier, 1))} : l'année ${hier.slice(0, 4)} est l'année en cours.

Ce qu'il regarde : ${onglet === 'annees' ? 'la même période (mois ou semaine) comparée d’une année sur l’autre' : 'une période de date à date, comparée à la période de même durée juste avant'}.
Chiffres Google Ads (euros HT ; « demandes » = conversions comptées par Google, surtout des demandes de devis ; attention : avant juin 2026 Google comptait surtout « generate_lead », la façon de compter a changé, et de mi-2026 au 10 décembre 2026 certaines demandes étaient comptées deux fois) :
${JSON.stringify(donnees)}

Écris « L'avis de Claude » en français simple, sans jargon, en 5 à 8 phrases courtes, en 2 ou 3 petits paragraphes :
1. Ce que montre la période regardée : la meilleure année (ou la meilleure partie de la période) et pourquoi, avec 2 ou 3 chiffres.
2. TOUJOURS : l'année en cours comparée aux autres années (avec « aLaMemeDate » pour comparer à égalité) : est-ce la meilleure année, ou moins bien que telle année, et pour quelle raison (plus de dépense, coût par demande plus cher, moins de demandes, campagnes différentes…).
3. Une conclusion claire : ça progresse ou ça recule, et une chose concrète à surveiller ou à demander à Grégoire.
Ne mets ni titre, ni liste à puces, ni astérisques. N'invente aucun chiffre : utilise seulement ceux fournis. Arrondis les euros à l'unité. Si une année a peu de données, dis-le plutôt que d'en tirer une conclusion.`;
}
function donneesAvis(toutes, onglet, q, hier) {
  if (onglet === 'annees') {
    const r = comparatifAnnees(toutes, q.type, q.ref, { hier });
    return { periodeRegardee: r.titre, enCoursCoupee: r.partiel, parAnnee: r.periodes.filter(p => p.actif).map(p => ({ annee: p.annee, du: p.du, au: p.au, ...court(p), parSpecialite: p.familles.slice(0, 8).map(f => ({ specialite: f.famille, depenseHT: f.sp, demandes: f.cv, coutParDemande: f.cpa })) })), anneesEntieres: anneesEnContexte(toutes, hier) };
  }
  const r = rapportPeriode(toutes, q.du, q.au);
  return { periode: { du: r.du, au: r.au, jours: r.jours, ...court(r.total) }, periodeDAvant: { ...r.precedente, ...court(r.prev) }, courbe: r.serie.map(s => ({ [r.granularite]: s.k, depenseHT: s.sp, demandes: s.cv, coutParDemande: s.cpa })).slice(-60), parSpecialite: r.familles.map(f => ({ specialite: f.famille, ...court(f), avant: court(f.prev) })), campagnes: r.campagnes.slice(0, 15).map(c => ({ nom: c.nom, statut: c.statut, ...court(c) })), anneesEntieres: anneesEnContexte(toutes, hier) };
}

/* ---------- routes et tâche du lundi ---------- */
function routes(app, A, { store, wrap, json, sameSite, peut, audit, ia, brevo, SITE, env = process.env, log = console, fetchImpl, maintenant = () => Date.now(), peutDepense = peut('admin') }) {
  const windsor = creerWindsor({ env, fetchImpl, log });
  const cache = creerCache({ store, windsor, log, maintenant });
  const geoMemo = new Map();
  async function geo(du, au) {
    const k = du + '|' + au, m = geoMemo.get(k);
    if (m && maintenant() - m.t < RAFRAICHIR_MS) return m.rows;
    const rows = (await windsor.lire(CHAMPS_GEO, du, au)).map(ligneGeo).filter(r => estJour(r.d));
    geoMemo.set(k, { t: maintenant(), rows });
    if (geoMemo.size > 30) geoMemo.delete(geoMemo.keys().next().value);
    return rows;
  }
  const geoSur = (du, au) => geo(du, au).catch(e => { log.error?.('[bilan ads] départements', e.message); return null; });
  async function modifsSur(du, au) {
    /* Google ne garde l'historique des modifications que 30 jours */
    const min = ajJ(jourParis(maintenant()), -29);
    if (au < min) return [];
    return windsor.lire(CHAMPS_MODIFS, du < min ? min : du, au).catch(e => { log.error?.('[bilan ads] modifications', e.message); return null; });
  }
  const reglages = async () => ({ email: '', sms: '', ...((await store.get('_bilanAds/reglages')) || {}) });

  async function faireBilan(lundi, { prevenir = false, commentaire = true } = {}) {
    const toutes = await cache.lignes({ force: true });
    const du = ajJ(lundi, -7), au = ajJ(lundi, -1);
    const evs = await modifsSur(du, au);
    const b = construireBilan(toutes, evs || [], lundi, { geo: await geoSur(du, au) });
    if (evs === null) b.modifsIndispo = true;
    const avant = await store.get('bilansAds/' + lundi);
    /* l'historique des modifications n'est gardé que 30 jours par Google : on ne perd jamais celui déjà figé */
    if (avant && (evs === null || !evs.length) && avant.modifications?.length) { b.modifications = avant.modifications; b.nbModifs = avant.nbModifs; b.parQui = avant.parQui; b.modifsIndispo = false; }
    if (commentaire && ia?.actif) {
      try { b.commentaire = String(await ia.demander(promptCommentaire(b), { effort: 'low', maxTokens: 1500, usage: 'Bilan Google Ads', auto: true })).trim(); }
      catch (e) { b.commentaireErreur = e.texte || e.message; log.error?.('[bilan ads] commentaire IA', e.message); }
    }
    await store.set('bilansAds/' + lundi, b);
    if (prevenir) await prevenirJeanLuc(b).catch(e => log.error?.('[bilan ads] envoi', e.message));
    return b;
  }

  async function prevenirJeanLuc(b) {
    const r = await reglages();
    const lien = String(SITE || '').replace(/\/$/, '') + '/admin/#/bilan-ads';
    const sens = b.semainePrec?.cv ? (b.semaine.cv >= b.semainePrec.cv ? 'en hausse' : 'en baisse') : '';
    const rouges = b.vigilance.filter(v => v.niveau === 'rouge').length;
    const resume = `Semaine du ${jourCourt(b.du)} au ${jourCourt(b.au)} : ${eur(b.semaine.sp)} HT dépensés, ${b.semaine.cv} demandes${sens ? ' (' + sens + ')' : ''}, ${eur(b.semaine.cpa)} par demande.${rouges ? ` ${rouges} point${rouges > 1 ? 's' : ''} à surveiller.` : ''}`;
    if (r.email && brevo) {
      const html = `<p>Bonjour Jean-Luc,</p><p>Votre bilan Google Ads de la semaine est prêt.</p><p><b>${resume}</b></p>${b.commentaire ? `<p style="white-space:pre-line">${String(b.commentaire).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</p>` : ''}<p><a href="${lien}">Voir le bilan complet avec les courbes</a></p>`;
      await brevo.sendEmail({ signature: false, to: r.email, subject: `Bilan Google Ads de la semaine : ${b.semaine.cv} demandes, ${eur(b.semaine.cpa)} par demande`, html, text: html.replace(/<[^>]+>/g, ' ') });
    }
    if (r.sms && brevo) await brevo.sendSms({ to: r.sms, content: `Magnolia - Bilan Google Ads : ${resume} Détail : Mon espace perso > Bilan Google Ads.`, lien: false });
  }

  /* chaque lundi, dès 7 h (heure de Paris) : bilan de la semaine passée, une seule fois */
  async function tour(now = maintenant()) {
    if (!windsor.actif()) return null;
    const auj = jourParis(now);
    if (new Date(auj + 'T00:00:00Z').getUTCDay() !== 1 || heureParis(now) < 7) return null;
    if (await store.get('bilansAds/' + auj)) return null;
    log.log?.('[bilan ads] bilan du lundi ' + auj);
    return faireBilan(auj, { prevenir: true });
  }

  const erreur = (res, e) => res.status(e.code === 'sans_cle' ? 409 : 502).json({ error: e.code === 'sans_cle' ? 'Windsor.ai n’est pas encore relié : ajoutez WINDSOR_API_KEY dans Railway.' : e.message, code: e.code || 'erreur' });

  A.get('/google-ads/bilan', peut('admin'), wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const L = (await store.list('bilansAds')).map(d => d.data).filter(Boolean).sort((a, b) => a.lundi < b.lundi ? 1 : -1);
    const voulu = estJour(req.query.lundi) ? L.find(b => b.lundi === req.query.lundi) : L[0];
    res.json({ relie: windsor.actif(), cache: await cache.etat(), semaines: L.map(b => ({ lundi: b.lundi, du: b.du, au: b.au, cv: b.semaine?.cv, sp: b.semaine?.sp })), bilan: voulu || null, reglages: await reglages() });
  }));
  A.post('/google-ads/bilan/refaire', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const lundi = estJour(req.body?.lundi) ? lundiDe(req.body.lundi) : lundiDe(jourParis(maintenant()));
    try { const b = await faireBilan(lundi); audit?.(req.ctx, 'bilan Google Ads refait', 'bilansAds/' + lundi, 'Bilan Google Ads'); res.json({ ok: true, bilan: b }); }
    catch (e) { erreur(res, e); }
  }));
  A.get('/google-ads/periode', peut('admin'), wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const hier = ajJ(jourParis(maintenant()), -1);
    let du = estJour(req.query.du) ? req.query.du : '2026-01-01', au = estJour(req.query.au) ? req.query.au : hier;
    if (du > au) [du, au] = [au, du];
    if (du < DEBUT_HISTO) du = DEBUT_HISTO;
    try {
      const toutes = await cache.lignes();
      const r = rapportPeriode(toutes, du, au, { geo: req.query.geo === '0' ? null : await geoSur(du, au) });
      res.json({ ...r, debutHisto: DEBUT_HISTO, cache: await cache.etat() });
    } catch (e) { erreur(res, e); }
  }));
  /* case « Budget AdWords » de Nouvelles opportunités (Jean-Luc, 2026-12-21) : dépense HT de la période choisie.
     Période qui touche aujourd'hui ou hier : chiffres relus chez Windsor s'ils ont plus d'une heure.
     Réservée aux personnes qui voient « Opportunités reçues par source » (peutDepense, server/sources-acces.js), pas à tous les administrateurs. */
  A.get('/google-ads/depense', peutDepense, wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const auj = jourParis(maintenant());
    let du = estJour(req.query.du) ? req.query.du : auj, au = estJour(req.query.au) ? req.query.au : auj;
    if (du > au) [du, au] = [au, du];
    try {
      const toutes = await cache.lignes(au >= ajJ(auj, -1) ? { ageMax: 3600e3 } : {});
      const t = total(entre(toutes, du, au));
      res.json({ du, au, sp: t.sp, cl: t.cl, maj: (await cache.etat())?.maj || null });
    } catch (e) { erreur(res, e); }
  }));
  A.get('/google-ads/annees', peut('admin'), wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const hier = ajJ(jourParis(maintenant()), -1);
    const type = ['semaine', 'trimestre', 'annee'].includes(req.query.type) ? req.query.type : 'mois';
    const ref = refAnnees(type, req.query.ref, hier);
    try { res.json({ ...comparatifAnnees(await cache.lignes(), type, ref, { hier }), ref, hier }); }
    catch (e) { erreur(res, e); }
  }));
  /* l'avis de Claude : gardé pour la journée (mêmes réglages = même avis, pas de coût en double), « refaire » le recalcule */
  A.post('/google-ads/avis', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const b = req.body || {}, hier = ajJ(jourParis(maintenant()), -1);
    const onglet = b.onglet === 'annees' ? 'annees' : 'periode';
    const tA = ['semaine', 'trimestre', 'annee'].includes(b.type) ? b.type : 'mois';
    const q = onglet === 'annees' ? { type: tA, ref: refAnnees(tA, b.ref, hier) } : { du: estJour(b.du) ? (b.du < DEBUT_HISTO ? DEBUT_HISTO : b.du) : '2026-01-01', au: estJour(b.au) ? b.au : hier };
    if (onglet === 'periode' && q.du > q.au) [q.du, q.au] = [q.au, q.du];
    const cle = 'avis-' + hier + '-' + onglet + '-' + Object.values(q).join('-');
    const garde = await store.get('_bilanAds/' + cle);
    if (garde && !b.refaire) return res.json(garde);
    if (!ia?.actif) return res.status(409).json({ error: 'L’IA n’est pas branchée (clé ANTHROPIC_API_KEY dans Railway).' });
    let toutes;
    try { toutes = await cache.lignes(); } catch (e) { return erreur(res, e); }
    try {
      const texte = String(await ia.demander(promptAvis({ onglet, donnees: donneesAvis(toutes, onglet, q, hier), hier }), { effort: 'low', maxTokens: 1500, usage: 'Bilan Google Ads (avis)' })).trim();
      const r = { texte, at: new Date(maintenant()).toISOString() };
      await store.set('_bilanAds/' + cle, r);
      res.json(r);
    } catch (e) { res.status(502).json({ error: e.texte || 'L’IA n’a pas répondu. Réessayez dans un instant.' }); }
  }));
  A.post('/google-ads/bilan/reglages', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const b = req.body || {};
    const r = { email: String(b.email || '').trim().slice(0, 120), sms: String(b.sms || '').replace(/[^\d+ ]/g, '').trim().slice(0, 20) };
    if (r.email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(r.email)) return res.status(400).json({ error: 'Adresse e-mail invalide.' });
    await store.set('_bilanAds/reglages', r);
    res.json({ ok: true, reglages: r });
  }));
  return { tour, faireBilan, cache, windsor };
}

module.exports = { routes, refAnnees, promptAvis, donneesAvis, anneesEnContexte, comparatifAnnees, periodesAnnees, numSemaine, construireBilan, rapportPeriode, modifications, traduire, quiFait, vigilance, famille, promptCommentaire, creerWindsor, creerCache, granularite, seaux, lundiDe, moisAvant, ajJ, ligneJour, ligneGeo, departementDe, DEBUT_HISTO };
