'use strict';
/* Spécialités du monde dès 5 personnes au lieu de 10 (Jean-Luc, 2026-12-27) : server/monde-min5.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../server/monde-min5');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('textes : le minimum change, jamais la composition', () => {
  assert.equal(M.texte('19,90 € TTC par personne, 10 personnes minimum.'), '19,90 € TTC par personne, 5 personnes minimum.');
  assert.equal(M.texte('18,90 € TTC par personne dès 10, livraison'), '18,90 € TTC par personne dès 5, livraison');
  assert.equal(M.texte('Minimum de 10 pièces par variété choisie.'), 'Minimum de 5 pièces par variété choisie.');
  for (const t of ['10 pièces par personne', 'à 35,10 € TTC', 'Vos 10 pièces']) assert.equal(M.texte(t), t);
});

test('formules du monde à 5, françaises et party inchangées, une seule fois', async () => {
  const docs = {
    a: { slug: 'a', sous: 'buffet-indien', unite: 'personne', min: 10, minimumTexte: 'Minimum : 10 personnes' },
    b: { slug: 'b', sous: 'couscous-party', unite: 'personne', min: 6 },
    c: { slug: 'c', rubrique: 'cocktails-buffets', unite: 'personne', min: 10 },
    d: { slug: 'd', sous: 'buffet-chinois', unite: 'portion', min: 1 },
  }, migr = {};
  const store = { get: async k => migr[k], list: async () => Object.entries(docs).map(([id, data]) => ({ id, data })), set: async (k, v) => { if (k.startsWith('_migr/')) migr[k] = v; else docs[k.split('/')[1]] = v; } };
  assert.equal(await M.mondeMin5(store), true);
  assert.deepEqual(Object.values(docs).map(p => p.min), [5, 6, 10, 1]);
  assert.equal(docs.a.minimumTexte, 'Minimum : 5 personnes');
  docs.a.min = 10; /* réglé ensuite au back-office : gardé */
  assert.equal(await M.mondeMin5(store), false);
  assert.equal(docs.a.min, 10);
});

test('site : plus aucune formule du monde à 10, fiche ouverte sur 5', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify({ email: 'chef@magnolia.test', password: 'mot-de-passe-essai' }) });
    const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    const lire = async s => (await fetch(base + '/api/admin/produits/' + s, { headers: { cookie, 'x-mg': '1' } })).json();
    for (const s of ['buffet-indien-nuit-des-maharajas', 'buffet-chinois-palais-de-jade', 'buffet-italien-nuit-a-venise', 'buffet-africain-maquis-d-abidjan', 'buffet-libanais-6-mezzes-1-plat', 'buffet-antillais-creole-prestige']) {
      const p = await lire(s); assert.equal(p.min, 5, s);
      const page = await get('/saveurs-du-monde/' + s);
      assert.match(page, /"min":5\b|&quot;min&quot;:5\b/, s);
      assert.doesNotMatch(page, /10 personnes minimum|Minimum : 10 personnes/, s);
    }
    assert.equal((await lire('grand-cocktail-magnolia')).min >= 10, true);
    assert.equal((await lire('couscous-royal')).min, 6);
    assert.match(await get('/anniversaire'), /buffets du monde[^<]*à partir de 5 personnes/);
  } finally { srv.close(); }
});
