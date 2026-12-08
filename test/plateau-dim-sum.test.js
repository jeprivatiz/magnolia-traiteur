'use strict';
/* Plateau chinois 100 % vapeur « Panier de Bambou » (Jean-Luc, 2026-12-03) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const D = require('../server/plateau-dim-sum');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Panier de Bambou : 14 dim sum, prix plancher, coût sous 50 %, 550 g minimum, photos présentes', () => {
  assert.equal(D.PRIX, 2390);
  const dimSum = D.ELEMENTS.find(e => /dim sum/.test(e[0]));
  assert.equal(dimSum[3].reduce((t, i) => t + i[1], 0), 14);
  assert.ok(D.coutHt() * 1.1 < D.PRIX * 0.5); // 14 dim sum (2026-12-08) : ~47 %, prix laissé à 23,90 € en attendant Jean-Luc
  assert.ok(D.poidsTotal() >= 550);
  for (const p of D.PHOTOS) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
});

test('Panier de Bambou : en ligne, à réchauffer, drapeau chinois, Tsingtao, fiche technique estimée', async () => {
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
    assert.match(page, new RegExp(`href="/plateaux-repas/${D.SLUG}" data-card( data-cuisine="[^"]+")? data-temp="chaud"`));
    const fiche = (await call('/plateaux-repas/' + D.SLUG)).j;
    assert.match(fiche, /Panier de Bambou/);
    assert.match(fiche, /14 dim sum vapeur/);
    assert.match(fiche, /23,90/);
    assert.match(fiche, /Tsingtao/);
    assert.match(fiche, /har-gow-vapeur\.webp/);
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const ft = (await call('/api/admin/fiches-techniques/' + D.SLUG)).j;
    assert.equal(ft.fiche.prerempli, false);
    assert.match(ft.fiche.estimee, /à vérifier/);
    assert.equal(ft.fiche.emballageCents, require("../server/fiches-techniques").EMBALLAGE_PLATEAU);
    assert.equal(ft.fiche.elements.length, 4);
  } finally { srv.close(); }
});

test('Panier de Bambou : une fiche déjà en ligne à 12 dim sum passe à 14 (3 + 3 raviolis), une seule fois', async () => {
  const docs = {
    ['produits/' + D.SLUG]: { id: D.SLUG, extrait: '12 dim sum vapeur : har gow', description: ['12 dim sum vapeur : har gow'],
      sousPhoto: ['- **12 dim sum vapeur** : 3 har gow aux crevettes, 3 siu mai au porc et aux crevettes, 2 brioches vapeur au porc laqué (char siu bao), 2 raviolis au poulet et à la ciboulette, 2 raviolis aux légumes (330 g)', 'Environ 700 g par plateau. Livré'] },
    ['fichesTechniques/' + D.SLUG]: D.ficheTechnique(),
  };
  docs['fichesTechniques/' + D.SLUG] = JSON.parse(JSON.stringify(docs['fichesTechniques/' + D.SLUG]).replace(/14 dim sum/g, '12 dim sum').replace(/"Ravioli poulet-ciboulette \(25 g\)","qte":3/, '"Ravioli poulet-ciboulette (25 g)","qte":2'));
  const store = { get: async k => docs[k], set: async (k, v) => { docs[k] = v; } };
  assert.equal(await D.dimSum14(store), true);
  const p = docs['produits/' + D.SLUG];
  assert.match(p.sousPhoto[0], /14 dim sum vapeur.*3 raviolis au poulet.*3 raviolis aux légumes \(380 g\)/);
  assert.equal(p.sousPhoto[1], 'Environ 750 g par plateau. Livré');
  assert.equal(p.extrait, '14 dim sum vapeur : har gow');
  const f = docs['fichesTechniques/' + D.SLUG], el = f.elements.find(e => /dim sum/.test(e.titre));
  assert.equal(el.ingredients.reduce((t, i) => t + i.qte, 0), 14);
  assert.equal(await D.dimSum14(store), false);
});
