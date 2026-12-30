'use strict';
/* Courbe des heures de travail : début, fin, trous, jours vides (Jean-Luc, 2026-12-30) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { courbe } = require('../server/presence-courbe');
const t = s => Date.parse(s);
const minutesDe = d => Math.round(d.plages.reduce((s, [a, b]) => s + b - a + 60e3, 0) / 60e3);

test('courbe : heures de Paris, trous de 30 min, jours vides, rien avant le premier signe', () => {
  const docs = [
    { jour: '2026-12-21', plages: [[t('2026-12-21T08:00:00Z'), t('2026-12-21T11:00:00Z')], [t('2026-12-21T11:20:00Z'), t('2026-12-21T12:00:00Z')], [t('2026-12-21T13:30:00Z'), t('2026-12-21T17:00:00Z')]] },
    { jour: '2026-12-23', plages: [[t('2026-12-23T13:00:00Z'), t('2026-12-23T22:59:30Z')]] },
  ];
  const r = courbe(docs, { du: '2026-12-01', au: '2026-12-31', aujourdhui: '2026-12-24', maintenant: t('2026-12-24T10:00:00Z'), minutesDe });
  assert.equal(r.depuis, '2026-12-21');
  assert.deepEqual(r.jours.map(j => j.jour), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
  const [a, vide, b] = r.jours;
  assert.equal(a.debut, 540, '9 h à Paris'); assert.equal(a.fin, 18 * 60 + 1);
  assert.deepEqual(a.trous, [[781, 870]], 'le trou de 20 min n’est pas montré');
  assert.equal(a.minutes, 433);
  assert.equal(vide.minutes, 0); assert.equal(vide.debut, null);
  assert.equal(b.debut, 840, 'commence à 14 h'); assert.equal(b.fin, 1440, 'jamais après minuit');
  assert.equal(courbe(docs, { aujourdhui: '2026-12-23', maintenant: t('2026-12-23T23:05:00Z'), minutesDe }).jours[2].enCours, true);
  assert.equal(courbe(docs, { du: '2026-12-23', au: '2026-12-23', aujourdhui: '2026-12-30', minutesDe }).jours.length, 1);
  assert.deepEqual(courbe([], { aujourdhui: '2026-12-30', minutesDe }), { depuis: '', jours: [] });
});

test('types de travail : minutes par rubrique et place dans la journée', () => {
  const a = t('2026-12-30T08:00:00Z'), b = t('2026-12-30T09:00:00Z'), c = t('2026-12-30T10:00:00Z');
  const r = courbe([{ jour: '2026-12-30', plages: [[a, c]], zones: { devis: 36e5, stocks: 366e4 }, segs: [[a, a, 'accueil'], [a, b, 'devis'], [b, c, 'stocks']] }], { aujourdhui: '2026-12-30', maintenant: c, minutesDe }).jours[0];
  assert.deepEqual(r.zones, { devis: 60, stocks: 61 });
  assert.deepEqual(r.segs, [[540, 600, 'devis'], [600, 661, 'stocks']], 'à la suite, sans trou, jusqu’à la dernière minute');
});

test('route : réservée au droit Équipe, mêmes minutes que le journal', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const app = await require('../server/index').createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, body) => { const r = await fetch(base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; }; };
  const chef = session(), romain = session(), C = '/api/admin/actions/presence-courbe';
  try {
    await chef('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    await chef('/api/admin/actions/equipe', { nom: 'romain goujon', email: 'romain@magnolia.test', password: 'provisoire-123', droits: {} });
    await romain('/api/auth/login', { email: 'romain@magnolia.test', password: 'provisoire-123' });
    const id = (await chef('/api/admin/actions/equipe')).j.find(u => u.email === 'romain@magnolia.test').id;
    await app.locals.store.set('_presence/' + id + '_2026-12-21', { uid: id, jour: '2026-12-21', who: 'Romain', plages: [[t('2026-12-21T13:00:00Z'), t('2026-12-21T16:00:00Z')]] });
    await romain('/api/admin/actions/presence?z=devis', {}); await new Promise(r => setTimeout(r, 50));
    assert.deepEqual((await chef(C + '?qui=' + id)).j.jours.at(-1).segs.map(x => x[2]), ['devis'], 'la rubrique est notée avec son heure');
    assert.equal((await romain(C + '?qui=' + id)).status, 403);
    assert.equal((await chef(C)).status, 400);
    const q = 'qui=' + id + '&du=2026-12-21&au=2026-12-21', r = (await chef(C + '?' + q)).j;
    assert.equal(r.jours[0].debut, 840);
    assert.equal(r.jours[0].minutes, (await chef('/api/admin/actions/journal?' + q)).j.personnes.find(p => p.cle === id).minutes);
  } finally { srv.close(); }
});
