'use strict';
/* Quatre plateaux végétariens et deux végans (Jean-Luc, 2026-12-03) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../server/plateaux-vegetariens');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('4 végétariens + 2 végans : 550-600 g, prix ≥ 23,90 €, coût < 45 %, entrée / plat / dessert, photos créditées', () => {
  assert.equal(M.PLATEAUX.filter(d => d.regime === 'vegetarien').length, 4);
  assert.equal(M.PLATEAUX.filter(d => d.regime === 'vegan').length, 2);
  const credits = fs.readFileSync(path.join(__dirname, '../data/credits-photos-univers.md'), 'utf8');
  for (const d of M.PLATEAUX) {
    const p = M.poidsTotal(d);
    assert.ok(p >= 550 && p <= 600, d.slug + ' poids ' + p);
    assert.ok(d.prix >= 2390 && d.prix <= 2990, d.slug + ' prix');
    assert.ok(M.coutHt(d) * 1.1 < d.prix * 0.45, d.slug + ' coût');
    for (const t of ['Entrée', 'Plat', 'Dessert']) assert.ok(d.elements.some(e => e[0] === t), d.slug + ' ' + t);
    assert.ok(d.elements.every(e => e[2] > 0 && e[3].every(i => i[1] > 0 && i[3] > 0)), d.slug + ' grammages et prix');
    assert.ok(['chaud', 'froid'].includes(d.temperature));
    for (const [id] of d.photos) assert.ok(credits.includes(`/photo/${id}/`), d.slug + ' crédit ' + id);
    if (d.regime === 'vegan') assert.doesNotMatch(JSON.stringify(d.elements), /beurre|crème|fromage|mozzarella|feta|paneer|yaourt|œuf|miel|lait(?! de coco)/i, d.slug + ' végan');
    assert.doesNotMatch(JSON.stringify(d.elements), /poulet|bœuf|porc|jambon|saumon|thon|crevette|gélatine|anchois/i, d.slug + ' sans viande ni poisson');
  }
});

test('page Plateaux repas : les 6 plateaux en vente, filtre Végétarien, fiche technique et halal des végans', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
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
    const page = (await call('/plateaux-repas')).j;
    for (const d of M.PLATEAUX) assert.match(page, new RegExp(`href="/plateaux-repas/${d.slug}" data-card( data-cuisine="[^"]+")? data-temp="${d.temperature}"${d.regime === 'vegan' ? ' data-halal="1"' : ''} data-vege="1"`), d.slug);
    const fiche = (await call('/plateaux-repas/plateau-repas-cedre')).j;
    assert.match(fiche, /Plateau végan : aucun produit d’origine animale/);
    assert.match(fiche, /<strong>Plat<\/strong> : 4 falafels/);
    assert.match((await call('/plateaux-repas/plateau-repas-maharani')).j, /2 minutes/);
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const ft = (await call('/api/admin/fiches-techniques/plateau-repas-portofino')).j;
    assert.equal(ft.fiche.emballageCents, require("../server/fiches-techniques").EMBALLAGE_PLATEAU);
    assert.match(ft.fiche.estimee, /à vérifier/);
    assert.equal(ft.fiche.elements.length, 4);
    const p = (await call('/api/admin/produits/plateau-repas-portofino')).j;
    assert.equal(p.coutCents, Math.round(M.coutHt(M.PLATEAUX[1]) * 1.1));
    assert.equal(p.regime, 'vegetarien');
    assert.equal(p.statut, 'visible');
  } finally { srv.close(); }
});
