'use strict';
/* Bilan Google Ads (2026-12-14) : chiffres lus chez Windsor.ai (simulé ici), bilan du lundi, points de vigilance, de date à date. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/bilan-ads');

/* faux Windsor : 4 campagnes depuis 2025, chiffres réguliers (Antillais rentable, Chinois qui dépense sans rien rapporter la dernière semaine) */
const CAMPS = [['1', '[KLEEK] Search - Traiteur Antillais', 60, 1.5], ['2', '[KLEEK] Search - Anniversaire', 90, 2], ['3', '[KLEEK] Search - Chinois', 20, 0.2], ['4', '[KLEEK] PMAX - Traiteur - Anniversaire', 70, 1.2]];
function fauxWindsor({ modifs = [] } = {}) {
  const appels = [];
  const f = async url => {
    const u = new URL(url), champs = u.searchParams.get('fields').split(','), du = u.searchParams.get('date_from'), au = u.searchParams.get('date_to');
    appels.push({ champs, du, au, cle: u.searchParams.get('api_key') });
    let data = [];
    if (champs.includes('change_event_change_date_time')) data = modifs;
    else if (champs.includes('city')) { for (let d = du; d <= au; d = B.ajJ(d, 1)) data.push({ date: d, city: 'Paris', region: 'Ile-de-France', clicks: 20, spend: 100, conversions: 2 }, { date: d, city: 'Chanteloup-les-Vignes', region: 'Ile-de-France', clicks: 3, spend: 10, conversions: 0.5 }); }
    else for (let d = du; d <= au; d = B.ajJ(d, 1)) for (const [id, nom, sp, cv] of CAMPS) {
      const derniere = d >= '2026-12-07';
      data.push({ date: d, campaign: nom, campaign_id: id, campaign_status: 'ENABLED', clicks: 30, impressions: 400, spend: id === '3' && derniere ? 25 : sp, conversions: id === '3' && derniere ? 0 : cv });
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ data }) };
  };
  f.appels = appels;
  return f;
}
const MODIFS = [
  { change_event_change_date_time: '2026-12-08 04:49:35.799767', change_event_change_resource_type: 'CAMPAIGN', change_event_resource_change_operation: 'UPDATE', change_event_user_email: 'Recommendations Auto-Apply', change_event_changed_fields: 'maximizeConversions.targetCpaMicros', change_event_client_type: 'GOOGLE_ADS_RECOMMENDATIONS_SUBSCRIPTION', change_event_campaign: 'customers/3354177074/campaigns/3' },
  { change_event_change_date_time: '2026-12-09 10:42:00.1', change_event_change_resource_type: 'CAMPAIGN_BUDGET', change_event_resource_change_operation: 'UPDATE', change_event_user_email: 'gregoire@exemple.fr', change_event_changed_fields: 'amountMicros', change_event_client_type: 'GOOGLE_ADS_WEB_CLIENT', change_event_campaign: 'customers/3354177074/campaigns/1' },
  { change_event_change_date_time: '2026-12-09 10:43:00.1', change_event_change_resource_type: 'AD_GROUP_CRITERION', change_event_resource_change_operation: 'CREATE', change_event_user_email: 'gregoire@exemple.fr', change_event_changed_fields: 'adGroup,criterionId,keyword.text,negative', change_event_client_type: 'GOOGLE_ADS_WEB_CLIENT', change_event_campaign: 'customers/3354177074/campaigns/1' },
  { change_event_change_date_time: '2026-12-09 10:44:00.1', change_event_change_resource_type: 'AD_GROUP_CRITERION', change_event_resource_change_operation: 'CREATE', change_event_user_email: 'gregoire@exemple.fr', change_event_changed_fields: 'adGroup,criterionId,keyword.text,negative', change_event_client_type: 'GOOGLE_ADS_WEB_CLIENT', change_event_campaign: 'customers/3354177074/campaigns/1' },
];

test('dates, familles, départements, traduction des modifications', () => {
  assert.equal(B.lundiDe('2026-12-13'), '2026-12-07');
  assert.equal(B.lundiDe('2026-12-14'), '2026-12-14');
  assert.equal(B.moisAvant('2026-03-31'), '2026-02-28');
  assert.equal(B.famille('[KLEEK] Search - Traiteur Antillais'), 'Antillais');
  assert.equal(B.famille('[KLEEK] Search Paëlla'), 'Paëlla');
  assert.equal(B.famille('PerfMax - Traiteur et event pro'), 'Entreprises');
  assert.equal(B.famille('Campagne X'), 'Autres');
  assert.equal(B.departementDe('Chevilly Larue', 'Ile-de-France'), 'Val-de-Marne (94)');
  assert.equal(B.departementDe('Saint-Aubin', 'Arrondissement of Palaiseau'), 'Essonne (91)');
  assert.equal(B.departementDe('Inconnueville', 'Ile-de-France'), 'Île-de-France (autre)');
  assert.equal(B.traduire(MODIFS[1]).quoi, 'Budget quotidien modifié');
  assert.equal(B.quiFait(MODIFS[0]).type, 'google');
  assert.equal(B.quiFait({ change_event_user_email: 'gregoireboniec.pro@gmail.com' }).type, 'gregoire');
  assert.equal(B.granularite('2026-12-01', '2026-12-13'), 'jour');
  assert.equal(B.granularite('2026-01-01', '2026-12-13'), 'semaine');
  assert.equal(B.granularite('2025-01-01', '2026-12-13'), 'mois');
});

test('bilan de la semaine : comparaisons et points de vigilance', () => {
  const rows = [];
  for (let d = '2026-09-01'; d <= '2026-12-13'; d = B.ajJ(d, 1)) for (const [id, nom, sp, cv] of CAMPS) rows.push(B.ligneJour({ date: d, campaign: nom, campaign_id: id, campaign_status: 'ENABLED', clicks: 30, impressions: 400, spend: id === '3' && d >= '2026-12-07' ? 25 : sp, conversions: id === '3' && d >= '2026-12-07' ? 0 : cv }));
  const b = B.construireBilan(rows, MODIFS, '2026-12-14');
  assert.equal(b.du, '2026-12-07'); assert.equal(b.au, '2026-12-13');
  assert.equal(b.semaine.sp, (60 + 90 + 25 + 70) * 7);
  assert.equal(b.semaine.cv, Math.round((1.5 + 2 + 1.2) * 7 * 10) / 10);
  assert.equal(b.moisEnCours.du, '2026-12-01'); assert.equal(b.moisEnCours.prev.du, '2026-11-01'); assert.equal(b.moisEnCours.prev.au, '2026-11-13');
  assert.equal(b.moisPrec.du, '2026-11-01'); assert.equal(b.moisPrec.au, '2026-11-30'); assert.equal(b.moisPrec.prev.du, '2026-10-01');
  assert.equal(b.serie12.length, 12);
  const titres = b.vigilance.map(v => v.niveau + ' ' + v.titre);
  assert.ok(titres.some(t => t.startsWith('rouge Google a modifié')), titres.join('\n'));
  assert.ok(titres.some(t => t.startsWith('rouge « [KLEEK] Search - Chinois » dépense sans rien')), titres.join('\n'));
  assert.ok(!titres.some(t => /Aucune intervention de Grégoire/.test(t)), 'Grégoire est intervenu');
  const regroupe = b.modifications.find(m => m.quoi === 'Exclusion ajoutée (mots-clés négatifs, zones…)' || m.quoi === 'Mot-clé ajouté');
  assert.equal(regroupe.n, 2, 'deux lignes identiques regroupées');
  assert.equal(b.parQui['Grégoire (KLEEK)'], 3);
  const sans = B.construireBilan(rows, [], '2026-12-14');
  assert.ok(sans.vigilance.some(v => /Aucune intervention de Grégoire/.test(v.titre)));
  assert.match(B.promptCommentaire(b), /Grégoire/);
});

test('de date à date : courbes, familles et départements', () => {
  const rows = [];
  for (let d = '2026-01-01'; d <= '2026-12-13'; d = B.ajJ(d, 1)) for (const [id, nom, sp, cv] of CAMPS) rows.push(B.ligneJour({ date: d, campaign: nom, campaign_id: id, spend: sp, conversions: cv, clicks: 10, impressions: 100 }));
  const geo = [{ date: '2026-06-01', city: 'Paris', region: '', spend: 50, conversions: 2, clicks: 5 }].map(B.ligneGeo);
  const r = B.rapportPeriode(rows, '2026-01-01', '2026-12-13', { geo });
  assert.equal(r.granularite, 'semaine');
  assert.equal(r.familles.map(f => f.famille).join(','), 'Anniversaire,Antillais,Chinois');
  assert.equal(r.familles[0].serie.length, r.serie.length);
  assert.equal(r.campagnes.length, 4);
  assert.equal(r.departements.liste[0].dep, 'Paris (75)');
  assert.ok(Math.abs(r.total.sp - 240 * 347) < 1);
});

test('sans clé Windsor : message clair', async () => {
  const w = B.creerWindsor({ env: {}, fetchImpl: async () => { throw new Error('jamais appelé'); } });
  assert.equal(w.actif(), false);
  await assert.rejects(w.lire(['date'], '2026-01-01', '2026-01-02'), e => e.code === 'sans_cle');
});

test('écrans : bilan refait avec le faux Windsor (lecture seule) et période', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ads-'));
  const { createApp } = require('../server/index');
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'uploads'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', WINDSOR_API_KEY: 'cle-essai' };
  const fw = fauxWindsor({ modifs: MODIFS });
  const questions = [];
  const app = await createApp({ env, noTimers: true, fetchWindsor: fw, iaAsk: async q => { questions.push(q); return 'La campagne progresse.\n\nGrégoire a travaillé.'; }, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; };
  try {
    assert.equal((await call('/api/admin/google-ads/bilan')).status, 401);
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    let r = await call('/api/admin/google-ads/bilan');
    assert.equal(r.j.relie, true); assert.equal(r.j.bilan, null);
    r = await call('/api/admin/google-ads/bilan/refaire', { method: 'POST', body: { lundi: '2026-12-14' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(r.j.bilan.du, '2026-12-07');
    assert.match(r.j.bilan.commentaire, /progresse/);
    assert.ok(fw.appels.every(a => a.cle === 'cle-essai'));
    assert.ok(fw.appels.some(a => a.du === B.DEBUT_HISTO), 'historique complet chargé une fois');
    r = await call('/api/admin/google-ads/annees?type=mois&ref=2025-11');
    assert.equal(r.status, 200); assert.equal(r.j.periodes[0].annee, 2025);
    r = await call('/api/admin/google-ads/bilan');
    assert.equal(r.j.semaines.length, 1); assert.equal(r.j.bilan.lundi, '2026-12-14');
    r = await call('/api/admin/google-ads/periode?du=2026-01-01&au=2026-12-13');
    assert.equal(r.status, 200);
    assert.equal(r.j.granularite, 'semaine');
    assert.ok(r.j.departements.liste.some(d => d.dep === 'Yvelines (78)'));
    /* l'avis de Claude : gardé pour la journée, refait sur demande */
    const n0 = questions.length;
    r = await call('/api/admin/google-ads/avis', { method: 'POST', body: { onglet: 'annees', type: 'mois', ref: '2025-11' } });
    assert.equal(r.status, 200); assert.match(r.j.texte, /progresse/);
    assert.match(questions.at(-1), /aLaMemeDate/); assert.match(questions.at(-1), /parAnnee/);
    await call('/api/admin/google-ads/avis', { method: 'POST', body: { onglet: 'annees', type: 'mois', ref: '2025-11' } });
    assert.equal(questions.length, n0 + 1, 'pas de second appel à l’IA');
    await call('/api/admin/google-ads/avis', { method: 'POST', body: { onglet: 'annees', type: 'mois', ref: '2025-11', refaire: true } });
    assert.equal(questions.length, n0 + 2);
    r = await call('/api/admin/google-ads/avis', { method: 'POST', body: { onglet: 'periode', du: '2026-01-01', au: '2026-12-13' } });
    assert.equal(r.status, 200); assert.match(questions.at(-1), /periodeDAvant/);
    r = await call('/api/admin/google-ads/bilan/reglages', { method: 'POST', body: { email: 'pas-une-adresse' } });
    assert.equal(r.status, 400);
    r = await call('/api/admin/google-ads/bilan/reglages', { method: 'POST', body: { email: 'jl@exemple.fr', sms: '06 12 34 56 78' } });
    assert.equal(r.j.reglages.sms, '06 12 34 56 78');
    /* tâche du lundi : rien un mardi, rien avant 7 h, une seule fois le lundi */
    assert.equal(await app.locals.bilanAds.tour(Date.parse('2026-12-15T08:00:00Z')), null);
    assert.equal(await app.locals.bilanAds.tour(Date.parse('2026-12-21T05:00:00Z')), null);
    const b = await app.locals.bilanAds.tour(Date.parse('2026-12-21T07:00:00Z'));
    assert.equal(b.lundi, '2026-12-21');
    assert.equal(await app.locals.bilanAds.tour(Date.parse('2026-12-21T09:00:00Z')), null);
  } finally { srv.close(); }
});

test('d’une année sur l’autre : même mois et même semaine les années d’avant, période en cours coupée aux jours passés', () => {
  const rows = [];
  for (let d = '2024-03-01'; d <= '2026-12-13'; d = B.ajJ(d, 1)) rows.push(B.ligneJour({ date: d, campaign: '[KLEEK] Search - Traiteur Antillais', campaign_id: '1', spend: d >= '2026-01-01' ? 20 : 10, conversions: 1, clicks: 5, impressions: 50 }));
  const m = B.comparatifAnnees(rows, 'mois', '2026-12', { hier: '2026-12-13' });
  assert.deepEqual(m.periodes.map(p => p.annee), [2026, 2025, 2024]);
  assert.equal(m.periodes[1].au, '2025-12-13', 'mêmes jours l’année d’avant');
  assert.equal(m.periodes[0].sp, 260); assert.equal(m.periodes[1].sp, 130);
  assert.equal(m.periodes[0].jours.at(-1).cv, 13, 'cumul');
  assert.equal(m.periodes[0].familles[0].famille, 'Antillais');
  const n = B.comparatifAnnees(rows, 'mois', '2025-11', { hier: '2026-12-13' });
  assert.equal(n.periodes[0].au, '2025-11-30'); assert.equal(n.periodes.length, 2, '2024 + 2025');
  const s = B.comparatifAnnees(rows, 'semaine', '2026-12-10', { hier: '2026-12-13' });
  assert.equal(s.titre, 'Semaine 50');
  assert.deepEqual(s.periodes.map(p => p.du), ['2026-12-07', '2025-12-08', '2024-12-09']);
  const t = B.comparatifAnnees(rows, 'trimestre', '2026-T4', { hier: '2026-12-13' });
  assert.deepEqual(t.periodes.map(p => p.du + '→' + p.au), ['2026-10-01→2026-12-13', '2025-10-01→2025-12-13', '2024-10-01→2024-12-13']);
  const a = B.comparatifAnnees(rows, 'annee', '2025', { hier: '2026-12-13' });
  assert.deepEqual(a.periodes.map(p => p.au), ['2025-12-31', '2024-12-31']);
  assert.equal(B.refAnnees('trimestre', '', '2026-12-13'), '2026-T4');
  const vieux = B.comparatifAnnees(rows, 'mois', '2024-02', { hier: '2026-12-13' });
  assert.equal(vieux.periodes.length, 1); assert.equal(vieux.periodes[0].actif, false);
});

/* case « Budget AdWords » de Nouvelles opportunités (2026-12-21) : dépense HT de la période choisie */
test('route /google-ads/depense : somme des dépenses de la période', async () => {
  const docs = new Map(), routesA = {};
  const store = { get: async k => docs.get(k) || null, set: async (k, v) => { docs.set(k, v); }, list: async () => [] };
  const A = { get: (p, ...h) => { routesA['GET ' + p] = h[h.length - 1]; }, post: () => {} };
  const id = f => f;
  const fetchImpl = fauxWindsor();
  B.routes({}, A, { store, wrap: id, json: id, sameSite: id, peut: () => id, env: { WINDSOR_API_KEY: 'x' }, log: {}, fetchImpl, maintenant: () => Date.parse('2026-12-21T09:00:00Z') });
  const appel = async q => { let out, code = 200; const res = { set() {}, status(c) { code = c; return res; }, json(j) { out = j; } }; await routesA['GET /google-ads/depense']({ query: q }, res); return { code, out }; };
  const { out } = await appel({ du: '2026-12-14', au: '2026-12-20' });
  /* 7 jours × (60 + 90 + 25 + 70) = 1 715 € */
  assert.equal(out.sp, 1715);
  assert.equal(out.cl, 7 * 4 * 30);
  const j = await appel({ du: '2026-12-20', au: '2026-12-14' });
  assert.equal(j.out.du, '2026-12-14');
  /* sans clé Windsor : erreur 409 sans_cle */
  const routesB = {}; const A2 = { get: (p, ...h) => { routesB[p] = h[h.length - 1]; }, post: () => {} };
  B.routes({}, A2, { store: { get: async () => null, set: async () => {}, list: async () => [] }, wrap: id, json: id, sameSite: id, peut: () => id, env: {}, log: {}, fetchImpl });
  let code, body; const res = { set() {}, status(c) { code = c; return res; }, json(x) { body = x; } };
  await routesB['/google-ads/depense']({ query: {} }, res);
  assert.equal(code, 409); assert.equal(body.code, 'sans_cle');
});
