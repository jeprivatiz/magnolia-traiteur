'use strict';
/* Plateaux repas (Jean-Luc, 2026-11-30) : vignette d'accueil, page /plateaux-repas, 10 plateaux en TTC, achat −40 %,
   et interrupteur « Affichée / Masquée » des vignettes d'univers (Catalogue › rubrique) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../server/plateaux-repas');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('prix d’achat = prix de vente − 40 %', () => {
  assert.equal(P.achat(2900), 1740);
  assert.equal(P.achat(3900), 2340);
  assert.equal(P.PLATEAUX.length, 10);
});

test('vignette, page et fiches des plateaux repas ; masquer puis réafficher', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return r;
  };
  try {
    const accueil = await (await fetch(base + '/')).text();
    assert.match(accueil, /href="\/plateaux-repas"/);
    const c = await app.locals.catalogue.get();
    const rubs = c.rubriques.filter(r => !r.discret).map(r => r.slug);
    assert.equal(rubs.indexOf('plateaux-repas'), rubs.indexOf('coffrets-plateaux') + 1, 'juste après Coffrets & plateaux');
    const L = c.byRub.get('plateaux-repas');
    assert.equal(L.length, 10);
    for (const p of L) {
      assert.equal(p.min, 5); assert.equal(p.coutCents, Math.round(p.prixCents * 0.6));
      assert.ok(p.photos[0].src.startsWith('/site/c/plateaux-repas/') && fs.existsSync(path.join(__dirname, '..', 'public', p.photos[0].src)), p.slug);
    }
    const r = await fetch(base + '/plateaux-repas');
    assert.equal(r.status, 200);
    const page = await r.text();
    assert.match(page, /Les plateaux repas/);
    assert.match(page, /29,00/);
    assert.doesNotMatch(page, /\bHT\b/);
    assert.doesNotMatch(page, /noon/i, 'le partenaire n’est jamais nommé');
    const fiche = await (await fetch(base + '/plateaux-repas/plateau-repas-umami')).text();
    assert.match(fiche, /Poulet teriyaki/);
    assert.doesNotMatch(fiche, /noon/i);

    /* interrupteur : masquée → plus de vignette, plus de page, plus de fiches ; réaffichée → tout revient */
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const rub = await (await call('/api/admin/rubriques')).json().then(l => l.find(x => x.slug === 'plateaux-repas'));
    assert.equal((await call('/api/admin/rubriques/plateaux-repas', { method: 'PUT', body: { ...rub, statut: 'masque' } })).status, 200);
    assert.doesNotMatch(await (await fetch(base + '/')).text(), /href="\/plateaux-repas"/);
    assert.equal((await fetch(base + '/plateaux-repas')).status, 404);
    assert.equal((await fetch(base + '/plateaux-repas/plateau-repas-umami')).status, 404);
    assert.doesNotMatch(await (await fetch(base + '/boutique?q=teriyaki')).text(), /plateau-repas-umami/);
    assert.equal((await call('/api/admin/rubriques/plateaux-repas', { method: 'PUT', body: { ...rub, statut: 'visible' } })).status, 200);
    assert.match(await (await fetch(base + '/')).text(), /href="\/plateaux-repas"/);
    assert.equal((await fetch(base + '/plateaux-repas/plateau-repas-umami')).status, 200);

    /* vignette Lieux masquée : les pages Lieux ne sont plus accessibles */
    const lieux = await (await call('/api/admin/rubriques')).json().then(l => l.find(x => x.slug === 'lieux'));
    if (lieux) {
      await call('/api/admin/rubriques/lieux', { method: 'PUT', body: { ...lieux, statut: 'masque' } });
      assert.equal((await fetch(base + '/lieux')).status, 404);
    }
  } finally { srv.close(); }
});
