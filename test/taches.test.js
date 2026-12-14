'use strict';
/* « Mes tâches » : personnelles, répétition, collage Todoist (IA simulée), rappel SMS ; lecture d'un agenda iCal. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../server/taches');

test('iCal : événement simple, fuseau, journée entière, répétition hebdomadaire et exception', () => {
  const ics = ['BEGIN:VCALENDAR',
    'BEGIN:VEVENT', 'UID:a', 'DTSTART;TZID=Europe/Paris:20261214T093000', 'DTEND;TZID=Europe/Paris:20261214T103000', 'SUMMARY:Dentiste', 'LOCATION:Massy', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:b', 'DTSTART:20261215T130000Z', 'DTEND:20261215T140000Z', 'SUMMARY:Banque', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:c', 'DTSTART;VALUE=DATE:20261216', 'SUMMARY:Salon', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:d', 'DTSTART;TZID=Europe/Paris:20261201T080000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH', 'EXDATE;TZID=Europe/Paris:20261217T080000', 'SUMMARY:Sport', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  const l = T.lireIcs(ics, '2026-12-14', '2026-12-21');
  const v = l.map(e => `${e.jour} ${e.heure} ${e.titre}`);
  assert.ok(v.includes('2026-12-14 09:30 Dentiste'), v.join(' | '));
  assert.ok(v.includes('2026-12-15 14:00 Banque'), 'UTC → heure de Paris');
  assert.ok(v.includes('2026-12-16  Salon'));
  assert.ok(v.includes('2026-12-14 08:00 Sport') && v.includes('2026-12-21 08:00 Sport'));
  assert.ok(!v.includes('2026-12-17 08:00 Sport'), 'exception respectée');
  assert.equal(T.suivante('2026-12-11', 'jours-ouvres'), '2026-12-14');
});

test('Mes tâches : ajout, chacun les siennes, répétition, import, rappel SMS', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const sms = [];
  const brevo = { live: false, sendSms: async o => { sms.push(o); return { ok: true }; }, sendEmail: async () => ({ ok: true }) };
  const iaAsk = async () => JSON.stringify([{ titre: 'Appeler le fleuriste', date: '2026-12-15', heure: '10:00', repete: '', priorite: 1 }, { titre: 'Compta', repete: 'semaine', date: '2026-12-14' }]);
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, brevo, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  try {
    const chef = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const st = app.locals.store;
    const u = (await st.list('_users'))[0];
    await st.set('_users/' + u.id, { ...u.data, portable: '0611223344' });
    const a = await chef('/api/admin/taches', { method: 'POST', body: { titre: 'Rappeler Martine', date: '2026-12-11', heure: '09:00' } });
    assert.equal(a.status, 200, JSON.stringify(a.j));
    const r = await chef('/api/admin/taches', { method: 'POST', body: { titre: 'Point stock', date: '2026-12-11', repete: 'semaine' } });
    await chef('/api/admin/taches/' + r.j.taches[0].id + '/fait', { method: 'POST', body: { fait: true } });
    const l = (await chef('/api/admin/taches')).j.taches;
    const ps = l.find(t => t.titre === 'Point stock');
    assert.equal(ps.fait, false, 'une tâche répétée revient');
    assert.ok(ps.date > '2026-12-11');
    /* import Todoist */
    const imp = await chef('/api/admin/taches/import', { method: 'POST', body: { texte: 'Appeler le fleuriste demain 10h p1\nCompta tous les lundis' } });
    assert.equal(imp.j.taches.length, 2);
    assert.equal(imp.j.taches[1].repete, 'semaine');
    assert.equal((await chef('/api/admin/taches', { method: 'POST', body: { taches: imp.j.taches } })).j.n, 2);
    /* un autre compte ne voit rien */
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'romain@magnolia.test', prenom: 'Romain', nomFamille: 'GOUJON', password: 'mot-de-passe-3-essai' } });
    const romain = session();
    await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'mot-de-passe-3-essai' } });
    assert.equal((await romain('/api/admin/taches')).j.taches.length, 0);
    /* pastille du menu : nombre de tâches pas faites, chacun les siennes */
    assert.equal((await chef('/api/admin/taches/compte')).j.aFaire, 4);
    assert.equal((await romain('/api/admin/taches/compte')).j.aFaire, 0);
    await chef('/api/admin/taches/' + a.j.taches.find(t => t.titre === 'Rappeler Martine').id + '/fait', { method: 'POST', body: { fait: true } });
    assert.equal((await chef('/api/admin/taches/compte')).j.aFaire, 3);
    await chef('/api/admin/taches/' + a.j.taches.find(t => t.titre === 'Rappeler Martine').id + '/fait', { method: 'POST', body: { fait: false } });
    /* « 📝 Ma to-do list » : posée à l'ajout (Barbara), retirable, et les anciennes Todoist le sont d'office */
    const td = await chef('/api/admin/taches', { method: 'POST', body: { titre: 'Commander les nappes', todo: true, par: 'barbara' } });
    let lt = (await chef('/api/admin/taches')).j.taches;
    assert.equal(lt.find(t => t.id === td.j.taches[0].id).todo, true);
    assert.equal(lt.find(t => t.titre === 'Rappeler Martine').todo, false);
    await chef('/api/admin/taches/' + td.j.taches[0].id, { method: 'PUT', body: { titre: 'Commander les nappes', todo: false } });
    lt = (await chef('/api/admin/taches')).j.taches;
    assert.equal(lt.find(t => t.id === td.j.taches[0].id).todo, false);
    assert.equal(T.estTodo({ par: 'Todoist' }), true);
    assert.equal(T.estTodo({ todoistId: '9', todo: false }), false);
    await chef('/api/admin/taches/' + td.j.taches[0].id + '/effacer', { method: 'POST', body: {} });
    assert.equal((await romain('/api/admin/taches/' + a.j.taches[0].id + '/fait', { method: 'POST', body: {} })).status, 404);
    /* rappel SMS à l'heure dite, une seule fois */
    const n = await app.locals.taches.tour(T.parisMs('2026-12-11', '09:05'));
    assert.equal(n, 1);
    assert.match(sms[0].content, /Rappeler Martine/);
    assert.equal(await app.locals.taches.tour(T.parisMs('2026-12-11', '09:06')), 0);
    /* Google Agenda : seule une adresse iCal de Google est acceptée */
    assert.equal((await chef('/api/admin/taches/google', { method: 'POST', body: { url: 'https://exemple.com/x' } })).status, 400);
  } finally { srv.close(); }
});
