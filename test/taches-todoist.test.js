'use strict';
/* Import Todoist par jeton (Jean-Luc 2026-12-14) : lecture seule, sans doublon, dates/priorités/projets, compte de la personne seulement. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../server/taches');

test('Todoist : conversion des tâches', () => {
  assert.equal(T.repeteTodoist('tous les jours'), 'jour');
  assert.equal(T.repeteTodoist('every weekday'), 'jours-ouvres');
  assert.equal(T.repeteTodoist('tous les lundis'), 'semaine');
  assert.equal(T.repeteTodoist('chaque mois'), 'mois');
  assert.deepEqual(T.dueTodoist({ date: '2026-12-15T10:30:00' }), { date: '2026-12-15', heure: '10:30' });
  assert.deepEqual(T.dueTodoist({ date: '2026-12-15T09:00:00Z' }), { date: '2026-12-15', heure: '10:00' });
  const t = T.depuisTodoist({ id: '1', content: 'Appeler [Martine](https://x)', priority: 4, project_id: 'p', due: { date: '2026-12-15', is_recurring: true, string: 'every week' }, labels: ['compta'] }, { p: 'Magnolia' });
  assert.equal(t.titre, 'Appeler Martine');
  assert.equal(t.priorite, 1);
  assert.equal(t.repete, 'semaine');
  assert.equal(t.projet, 'Magnolia');
  assert.match(t.note, /compta/);
});

test('Todoist : import par jeton dans SES tâches, sans doublon', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const appels = [];
  const items = [
    { id: '11', content: 'Rappeler le fleuriste', priority: 4, project_id: 'in', due: { date: '2026-12-15T10:00:00' } },
    { id: '12', content: 'Compta', priority: 1, project_id: 'pm', due: { date: '2026-12-14', is_recurring: true, string: 'tous les lundis' } },
    { id: '13', content: 'Déjà faite', checked: true },
    { id: '14', content: 'Tâche de Romain', responsible_uid: '999' },
    { id: '15', content: 'Commander les verres', priority: 2 },
  ];
  const fetchTodoist = async (url, o) => {
    appels.push({ url, auth: o.headers.authorization, method: o.method });
    if (o.headers.authorization !== 'Bearer abcdefabcdefabcdefabcdef0123456789abcd') return { ok: false, status: 401, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ user: { id: '42' }, projects: [{ id: 'in', name: 'Inbox' }, { id: 'pm', name: 'Magnolia' }], items }) };
  };
  const brevo = { live: false, sendSms: async () => ({ ok: true }), sendEmail: async () => ({ ok: true }) };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, brevo, fetchTodoist, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  try {
    const chef = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* une tâche déjà collée à la main : pas de doublon */
    await chef('/api/admin/taches', { method: 'POST', body: { titre: 'Commander les verres' } });
    assert.equal((await chef('/api/admin/taches/todoist', { method: 'POST', body: { token: 'mauvaisjetonmauvaisjeton12' } })).status, 400);
    const r = await chef('/api/admin/taches/todoist', { method: 'POST', body: { token: 'abcdefabcdefabcdefabcdef0123456789abcd', auto: true } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(r.j.n, 2);
    assert.equal(r.j.deja, 1);
    assert.ok(appels.every(a => a.method === 'POST' && a.url.endsWith('/api/v1/sync')), 'lecture seule (sync)');
    const l = (await chef('/api/admin/taches')).j.taches;
    const fl = l.find(t => t.titre === 'Rappeler le fleuriste');
    assert.equal(fl.date, '2026-12-15'); assert.equal(fl.heure, '10:00'); assert.equal(fl.priorite, 1); assert.equal(fl.projet, '');
    assert.equal(fl.todo, true, 'Todoist = « Ma to-do list »');
    const co = l.find(t => t.titre === 'Compta');
    assert.equal(co.repete, 'semaine'); assert.equal(co.projet, 'Magnolia'); assert.equal(co.priorite, 4);
    assert.ok(!l.some(t => /Déjà faite|Romain/.test(t.titre)));
    /* relancer : rien en double, même si une tâche a été effacée ici */
    await chef('/api/admin/taches/' + co.id + '/effacer', { method: 'POST', body: {} });
    const r2 = await chef('/api/admin/taches/todoist', { method: 'POST', body: {} });
    assert.equal(r2.j.n, 0);
    const st = (await chef('/api/admin/taches/todoist')).j;
    assert.equal(st.relie, true); assert.equal(st.auto, true); assert.equal(st.fin, 'abcd'); assert.ok(!('token' in st));
    /* nouvelle tâche Todoist reprise au tour suivant */
    items.push({ id: '16', content: 'Nouvelle', priority: 1 });
    assert.equal(await app.locals.taches.tourTodoist(Date.now(), true), 1);
  } finally { srv.close(); }
});
