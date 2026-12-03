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

test('Panier de Bambou : 12 dim sum, prix plancher, coût sous 45 %, 550 g minimum, photos présentes', () => {
  assert.equal(D.PRIX, 2390);
  const dimSum = D.ELEMENTS.find(e => /dim sum/.test(e[0]));
  assert.equal(dimSum[3].reduce((t, i) => t + i[1], 0), 12);
  assert.ok(D.coutHt() * 1.1 < D.PRIX * 0.45);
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
    assert.match(fiche, /12 dim sum vapeur/);
    assert.match(fiche, /23,90/);
    assert.match(fiche, /Tsingtao/);
    assert.match(fiche, /har-gow-vapeur\.webp/);
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const ft = (await call('/api/admin/fiches-techniques/' + D.SLUG)).j;
    assert.equal(ft.fiche.prerempli, false);
    assert.match(ft.fiche.estimee, /à vérifier/);
    assert.equal(ft.fiche.emballageCents, 460);
    assert.equal(ft.fiche.elements.length, 4);
  } finally { srv.close(); }
});
