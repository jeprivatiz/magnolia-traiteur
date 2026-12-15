'use strict';
/* Pause automatique de Barbara par personne (Jean-Luc 2026-12-15) : plages qui passent minuit, jours, propriétaire toujours ouvert. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('../server/barbara-horaires');

/* 2026-12-15 est un mardi ; décembre = UTC+1 à Paris */
const paris = (j, h) => new Date(`2026-12-${j}T${h}:00+01:00`);

test('plage 19 h → 9 h tous les jours, passage de minuit', () => {
  const p = { jours: 'tous', de: '19:00', a: '09:00' };
  assert.equal(H.pauseEnCours(p, paris(15, '18:59')), null);
  assert.equal(H.pauseEnCours(p, paris(15, '19:00')).retour, '9 h');
  assert.ok(H.pauseEnCours(p, paris(16, '03:00')));
  assert.ok(H.pauseEnCours(p, paris(16, '08:59')));
  assert.equal(H.pauseEnCours(p, paris(16, '09:00')), null);
  assert.equal(H.resume(p), 'Pause tous les jours de 19 h à 9 h le lendemain');
});

test('du lundi au vendredi : vendredi soir → samedi 9 h, samedi soir ouvert', () => {
  const p = { jours: 'semaine', de: '19:30', a: '09:00' };
  assert.ok(H.pauseEnCours(p, paris(18, '22:00'))); /* vendredi */
  assert.ok(H.pauseEnCours(p, paris(19, '08:00'))); /* samedi matin, suite de vendredi */
  assert.equal(H.pauseEnCours(p, paris(19, '22:00')), null); /* samedi soir */
  assert.equal(H.pauseEnCours(p, paris(21, '08:00')), null); /* lundi matin : dimanche soir non coupé */
  assert.equal(H.pauseEnCours(p, paris(15, '19:29')), null);
  assert.ok(H.pauseEnCours(p, paris(15, '19:30')));
});

test('plage dans la même journée et réglages invalides', () => {
  const p = { jours: 'tous', de: '12:00', a: '14:30' };
  assert.equal(H.pauseEnCours(p, paris(15, '13:00')).retour, '14 h 30');
  assert.equal(H.pauseEnCours(p, paris(15, '15:00')), null);
  assert.equal(H.nettoyer({ jours: 'tous', de: '09:00', a: '09:00' }), null);
  assert.equal(H.nettoyer({ jours: 'x', de: '19:00', a: '09:00' }), null);
  assert.equal(H.nettoyer({ jours: 'tous', de: '25:00', a: '09:00' }), null);
});

test('route : Jean-Luc règle la pause d’une personne, Barbara refuse pendant la pause, lui reste ouvert', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const mk = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
      const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
      const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      return { status: r.status, json: await r.json().catch(() => ({})) };
    }; };
    const chef = mk();
    assert.equal((await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const acces = (await chef('/api/admin/barbara-acces')).json;
    const moi = acces.find(u => u.moi);
    assert.equal((await chef('/api/admin/barbara-horaires', { method: 'POST', body: { uid: moi.id, jours: 'tous', de: '00:00', a: '23:30' } })).status, 400);
    /* une collègue */
    const cree = await chef('/api/admin/actions/equipe', { method: 'POST', body: { prenom: 'Stéphanie', nomFamille: 'TEST', email: 'steph@magnolia.test', password: 'mot-de-passe-steph', droits: {} } });
    assert.ok(cree.status < 300, JSON.stringify(cree.json));
    const steph = (await chef('/api/admin/barbara-acces')).json.find(u => u.email === 'steph@magnolia.test');
    /* pause qui couvre tout de suite (00:00 → 23:59 n'existe pas en demi-heures : on prend toute la journée moins 30 min autour de maintenant) */
    const now = new Date(), hh = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(now);
    const de = String(hh).padStart(2, '0') + ':00', a = String((hh + 2) % 24).padStart(2, '0') + ':00';
    const r = await chef('/api/admin/barbara-horaires', { method: 'POST', body: { uid: steph.id, jours: 'tous', de, a } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.ok(r.json.enPause);
    const s = mk();
    assert.equal((await s('/api/auth/login', { method: 'POST', body: { email: 'steph@magnolia.test', password: 'mot-de-passe-steph' } })).status, 200);
    const sess = (await s('/api/session')).json;
    assert.equal(sess.barbara, false); assert.ok(sess.barbaraPause);
    const b = await s('/api/admin/barbara/memo');
    assert.equal(b.status, 403); assert.match(b.json.error, /revient à/);
    /* le chef garde Barbara */
    assert.notEqual((await chef('/api/admin/barbara/memo')).status, 403);
    /* retirer la pause */
    assert.equal((await chef('/api/admin/barbara-horaires', { method: 'POST', body: { uid: steph.id, jours: '' } })).json.horaire, null);
    assert.notEqual((await s('/api/admin/barbara/memo')).status, 403);
  } finally { srv.close(); }
});
