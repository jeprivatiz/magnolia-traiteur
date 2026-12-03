'use strict';
/* Plateaux en vente (Jean-Luc, 2026-12-03) : liste complète des plateaux (en vente, rupture, masqués) avec étiquettes pour les bulles
   du back-office ; Halal / Casher / Végétarien / Végan d'un clic ; masqué remis sur le site ; filtres Casher et Végan sur la page. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const FM = require('../server/plateaux-froids-monde');

test('spécialité d’un plateau : parenthèses du titre, sinon origine', () => {
  assert.equal(FM.specialiteDe({ titre: 'Plateau Riviera (français)' }), 'français');
  assert.equal(FM.specialiteDe({ titre: 'Plateau repas · Cap au Nord', origine: 'Norvégien' }), 'norvégien');
  assert.equal(FM.specialiteDe({ titre: 'Plateau (12 pièces)' }), '');
});

test('gestion des plateaux : liste, étiquettes, remise sur le site, filtres publics', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    let d = (await call('/api/admin/plateaux')).j;
    const g = sl => d.gestion.find(x => x.slug === sl);
    assert.ok(d.gestion.length > d.vitrine.length, 'les masqués sont aussi listés');
    assert.equal(g('plateau-repas-riviera').etat, 'vente');
    assert.equal(g('plateau-repas-fjord').etat, 'masque');
    assert.equal(g('plateau-repas-jardin-de-canton').specialite, 'chinois');
    assert.equal(g('plateau-repas-jardin-potager').regime, 'vegetarien');
    /* étiquettes d'un clic */
    assert.equal((await call('/api/admin/plateaux/gestion/plateau-repas-riviera', { method: 'PUT', body: { casher: true, regime: 'vegan' } })).status, 200);
    assert.equal((await call('/api/admin/plateaux/gestion/plateau-repas-riviera', { method: 'PUT', body: {} })).status, 400);
    assert.equal((await call('/api/admin/plateaux/gestion/inconnu', { method: 'PUT', body: { halal: true } })).status, 404);
    /* masqué remis sur le site */
    assert.equal((await call('/api/admin/plateaux/gestion/plateau-repas-fjord', { method: 'PUT', body: { afficher: true } })).status, 200);
    d = (await call('/api/admin/plateaux')).j;
    assert.equal(g('plateau-repas-riviera').casher, true); assert.equal(g('plateau-repas-riviera').regime, 'vegan');
    assert.equal(g('plateau-repas-fjord').etat, 'vente');
    /* page publique : boutons Casher et Végan, cartes marquées */
    const html = await (await fetch(base + '/plateaux-repas')).text();
    assert.match(html, /data-f="casher"/); assert.match(html, /data-f="vegan"/);
    assert.match(html, /data-casher="1"/);
    /* coffrets à partager (Jean-Luc, 2026-12-03) : listés, retirés de la page Plateaux repas seulement */
    const cof = d.gestion.find(x => x.type === 'coffret' && x.etat === 'vente');
    assert.ok(cof, 'un coffret proposé avec les plateaux');
    assert.ok(d.gestion.some(x => x.type === 'partage'), 'des plateaux à partager');
    const avant = await (await fetch(base + '/plateaux-repas')).text();
    assert.ok(avant.includes('/plateaux-repas/' + cof.slug));
    assert.equal((await call('/api/admin/plateaux/gestion/' + cof.slug, { method: 'PUT', body: { avecPlateaux: false } })).status, 200);
    const apres = await (await fetch(base + '/plateaux-repas')).text();
    assert.ok(!apres.includes('/plateaux-repas/' + cof.slug), 'retiré de la page Plateaux repas');
    const cp = await (await fetch(base + '/coffrets-plateaux')).text();
    assert.ok(cp.includes(cof.slug), 'toujours dans Coffrets & plateaux');
    d = (await call('/api/admin/plateaux')).j;
    assert.equal(g(cof.slug).etat, 'rupture');
    assert.equal((await call('/api/admin/plateaux/gestion/' + cof.slug, { method: 'PUT', body: { avecPlateaux: true } })).status, 200);
    assert.ok((await (await fetch(base + '/plateaux-repas')).text()).includes('/plateaux-repas/' + cof.slug));
    /* masquer de nouveau */
    assert.equal((await call('/api/admin/plateaux/gestion/plateau-repas-fjord', { method: 'PUT', body: { afficher: false } })).status, 200);
    d = (await call('/api/admin/plateaux')).j;
    assert.equal(g('plateau-repas-fjord').etat, 'masque');
  } finally { srv.close(); }
});
