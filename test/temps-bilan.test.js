'use strict';
/* Bilan des heures (2026-12-31) : 35 h par semaine, 151,67 h par mois, pour les personnes cochées dans les réglages. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/temps-bilan');
const R = B.DEFAUT, f = (date, h) => ({ uid: 's', date, minutes: Math.round(h * 60) });
const at = s => new Date(s + '+01:00');

test('fin de semaine : félicitations à 35 h, avertissement au-delà, jamais avant le vendredi 17 h', () => {
  const L = [f('2027-01-05', 20), f('2027-01-08', 15)];
  assert.deepEqual(B.messages(L, R, at('2027-01-08T16:59')), []);
  const ok = B.messages(L, R, at('2027-01-08T17:00')); assert.equal(ok.length, 1); assert.equal(ok[0].type, 'bravo'); assert.match(ok[0].texte, /35 h cette semaine/);
  assert.match(B.messages(L, R, at('2027-01-11T08:00'))[0].texte, /la semaine dernière/, 'lundi : le bilan de la semaine finie attend encore');
  assert.deepEqual(B.messages(L, R, at('2027-01-18T08:00')), [], 'deux semaines après : trop tard');
  const non = B.messages([...L, f('2027-01-07', 0.25)], R, at('2027-01-07T12:00')); assert.equal(non[0].type, 'attention'); assert.match(non[0].detail, /35 h 15, au lieu de 35 h/);
  assert.deepEqual(B.messages([], R, at('2027-01-08T18:00')), [], 'rien noté : rien à dire');
});

test('mois : dépassement au-dessus de 151 h 40, message court ; SMS dès la 3e semaine', () => {
  const S = n => ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'].slice(0, n).map(d => f(d, 36));
  assert.deepEqual(B.smsDus('Alice', S(2), R, at('2027-01-15T10:00')), []);
  const t = B.smsDus('Alice', S(3), R, at('2027-01-22T10:00')); assert.equal(t.length, 1); assert.match(t[0].texte, /^Attention, heures dépassées : Alice, 3e semaine/);
  assert.match(B.messages(S(2), R, at('2027-01-13T10:00')).find(m => m.cle.startsWith('s:2027-01-11')).detail, /2e semaine/);
  assert.equal(B.compter([f('2027-01-04', 151), f('2027-01-05', 40 / 60)], R).mois[0].depasse, false, '151 h 40 pile');
  const M = [...S(4), f('2027-01-29', 8)], m = B.messages(M, R, at('2027-01-29T10:00')).find(x => x.type === 'depasse');
  assert.equal(m.titre, 'Vous êtes en dépassement d’horaire'); assert.doesNotMatch(JSON.stringify(B.messages(M, R, at('2027-01-29T10:00'))), /SMS|contact/i);
  assert.equal(B.smsDus('Alice', M, R, at('2027-01-29T10:00')).filter(x => x.cle === 'm:2027-01').length, 1);
  assert.deepEqual(B.compter([f('2026-12-20', 60)], R), { semaines: [], mois: [] }, 'rien avant la règle');
  /* à cheval sur deux mois : la semaine compte dans celui où elle finit */
  assert.equal(B.compter([f('2027-01-25', 36), f('2027-02-01', 36)], R).semaines.map(s => s.mois + s.rang).join(), '2027-01' + 1 + ',2027-02' + 1);
});

test('personne par défaut, choix dans les réglages ; un seul SMS ; message vu une fois, au téléphone comme au back-office', async () => {
  assert.equal(B.suivi(R, 'x'), false); assert.equal(B.suivi({ alertes: { x: true } }, 'x'), true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: '' };
  const app = await require('../server/index').createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  const mk = () => { let c = ''; return async (u, method = 'GET', body) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: c }, body: body && JSON.stringify(body) }); if (r.headers.get('set-cookie')) c = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; }; };
  try {
    const chef = mk(), st = mk(), her = mk();
    await chef('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    for (const [p, e] of [['Alice', 's@x.test'], ['Bruno', 'h@x.test']]) await chef('/api/admin/actions/equipe', 'POST', { prenom: p, nomFamille: 'ESSAI', portable: '0611111111', email: e, password: 'essai-essai-123', droits: { toutes: false } });
    const U = (await chef('/api/admin/actions/equipe')).j, S = U.find(u => u.email === 's@x.test').id, H = U.find(u => u.email === 'h@x.test').id;
    for (const [u, n] of [[S, 'Alice ESSAI'], [H, 'Bruno ESSAI']]) for (const [i, d] of ['2027-01-04', '2027-01-11', '2027-01-18'].entries()) await store.set(`heuresSup/${u}-${i}`, { uid: u, nom: n, date: d, debut: '00:00', fin: '12:00', minutes: 36 * 60, taches: [], createdAt: d });
    const out = async () => (await store.list('_outbox')).filter(d => /heures dépassées/.test(JSON.stringify(d.data)));
    const now = at('2027-01-20T10:00');
    await chef('/api/admin/temps/reglages', 'PUT', { alertes: { [S]: true } });
    assert.equal(await app.locals.temps.alertes(now), 0, 'aucun portable connu : rien ne part, rien n’est noté comme envoyé');
    assert.equal((await chef('/api/admin/temps/reglages', 'PUT', { alerteTel: '06 99 99 99 99', alertes: { [S]: true } })).status, 200);
    assert.equal(await app.locals.temps.alertes(at('2027-01-20T03:00')), 0, 'pas la nuit');
    assert.equal(await app.locals.temps.alertes(now), 1); assert.equal(await app.locals.temps.alertes(now), 0, 'jamais deux fois');
    const O = await out(); assert.equal(O.length, 1); assert.match(JSON.stringify(O[0].data), /Alice ESSAI, 3e semaine/); assert.doesNotMatch(JSON.stringify(O[0].data), /Bruno/);

    /* message à l'écran : seuil abaissé pour ne pas dépendre du jour où le test tourne */
    await her('/api/auth/login', 'POST', { email: 'h@x.test', password: 'essai-essai-123' }); await st('/api/auth/login', 'POST', { email: 's@x.test', password: 'essai-essai-123' });
    await chef('/api/admin/temps/reglages', 'PUT', { semMax: 1, moisMax: 1 }); /* le mois aussi : aucune semaine ne compte avant le 4/01/2027 */
    const J = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    for (const u of [S, H]) await store.set('heuresSup/j-' + u, { uid: u, nom: 'x', date: J, debut: '08:00', fin: '10:00', minutes: 120, taches: [] });
    const m = (await st('/api/admin/temps/bilan')).j.messages; assert.match(m[0].type, /^(attention|depasse)$/); assert.deepEqual((await her('/api/admin/temps/bilan')).j.messages, []);
    const jeton = (await chef('/api/admin/actions/heures-sup/lien/' + S, 'POST', {})).j.lien.split('/').pop(), tel = mk();
    assert.equal((await tel(`/api/heures/${jeton}/bilan`)).j.messages[0].cle, m[0].cle);
    await tel(`/api/heures/${jeton}/bilan`, 'POST', { cle: m[0].cle }); assert.ok(!(await st('/api/admin/temps/bilan')).j.messages.some(x => x.cle === m[0].cle), 'vu au téléphone = vu partout');
    await store.set('_temps/reglages', { ...(await store.get('_temps/reglages')), diversMax: 2, divers5: undefined }); assert.equal((await st('/api/admin/temps')).j.reglages.diversMax, 5, 'Divers : 5 % maximum');
    const vue = (await st('/api/admin/temps')).j.reglages; assert.equal(vue.alerteTel, undefined); assert.equal(vue.alertes, undefined); assert.equal(vue.bilans, undefined);
    const g = (await chef('/api/admin/temps')).j; assert.deepEqual(g.personnes.filter(p => p.alerte).map(p => p.uid), [S]);
  } finally { srv.close(); app.locals.arret?.(); fs.rmSync(dir, { recursive: true, force: true }); }
});
