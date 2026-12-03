'use strict';
/* « Qui prévenir » (Jean-Luc, 2026-12-03) : Frank CHANG coche « Chinois » (3 plateaux) → l'essai et les vraies commandes
   lui annoncent bien CHACUN des 3 plateaux chinois (avant : l'essai envoyait le même menu type de 2 plateaux à tout le monde). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PCMD = require('../server/plateaux-commandes');

test('essai d’une personne qui suit les plateaux chinois : tous ses plateaux y sont', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const r0 = await call('/api/admin/plateaux');
    const chinois = r0.j.plateaux.filter(x => x.origine === 'chinois');
    assert.ok(chinois.length >= 3, 'au moins 3 plateaux chinois : ' + chinois.map(x => x.nom).join(', '));
    const put = await call('/api/admin/plateaux/reglages', { method: 'PUT', body: { actif: true, personnes: [
      { nom: 'frank chang', tel: '0655555555', email: 'frank@example.test', canaux: ['sms', 'email'], contenu: 'cuisine', plateaux: chinois.map(x => x.slug) },
      { nom: 'Tout le monde', tel: '0666666666', canaux: ['sms'], contenu: 'tout' },
    ] } });
    assert.equal(put.status, 200);
    const frank = put.j.reglages.personnes[0];
    assert.deepEqual(frank.plateaux, chinois.map(x => x.slug), 'les 3 plateaux enregistrés');
    /* essai pour Frank seul */
    const es = await call('/api/admin/plateaux/essai', { method: 'POST', body: { id: frank.id } });
    assert.equal(es.status, 200);
    const sms = envois.find(e => e.k === 'sms' && e.to === '0655555555'), mail = envois.find(e => e.k === 'email');
    assert.ok(sms && mail, 'SMS et e-mail partis');
    for (const x of chinois) { assert.ok(sms.content.includes(x.nom), 'SMS : ' + x.nom + '\n' + sms.content); assert.ok(mail.html.includes(x.nom), 'e-mail : ' + x.nom); }
    assert.ok(!envois.some(e => e.to === '0666666666'), 'essai de Frank seulement');
    /* essai à tous : l'autre personne garde le menu type */
    envois.length = 0;
    await call('/api/admin/plateaux/essai', { method: 'POST', body: {} });
    assert.ok(envois.some(e => e.to === '0666666666'));
    assert.ok(chinois.every(x => envois.find(e => e.to === '0655555555').content.includes(x.nom)));
    /* aperçu : idem */
    const ap = await call('/api/admin/plateaux/apercu', { method: 'POST', body: { personnes: put.j.reglages.personnes } });
    for (const x of chinois) assert.ok(ap.j.apercus[0].sms.includes(x.nom));
    /* vraie commande avec les 3 plateaux chinois + un autre : Frank reçoit les 3, pas l'autre */
    const c = await app.locals.catalogue.get();
    const autre = r0.j.plateaux.find(x => x.origine !== 'chinois');
    const cmd = PCMD.exemple(c.produits.filter(p => [...chinois, autre].some(x => x.slug === p.slug)), '2030-01-10', [...chinois, autre].map(x => x.slug));
    const k = PCMD.pourPersonne(cmd, frank);
    assert.deepEqual(k.plateaux.map(x => x.slug).sort(), chinois.map(x => x.slug).sort());
  } finally { srv.close(); }
});
