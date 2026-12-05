'use strict';
/* 2 nouveaux buffets indiens complémentaires (Jean-Luc, 2026-12-05) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const IF = require('../server/indien-formules');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('2 buffets indiens : prix, achat à 45 % de marge, photos locales', () => {
  assert.deepEqual(IF.FORMULES.map(f => [f.slug, f.prixCents]), [['buffet-indien-apero-bollywood', 1590], ['buffet-indien-nuit-des-maharajas', 4290]]);
  for (const f of IF.FORMULES) {
    assert.equal(f.coutCents, Math.round(f.prixCents * 0.55), f.slug);
    for (const [src] of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', src)), src);
    for (const g of f.groupes) for (const o of g.options) for (const src of o.photos || []) assert.ok(fs.existsSync(path.join(__dirname, '../public', src)), src);
  }
});

test('les 4 buffets sont dans « Nos buffets » de la page indienne, nom puis formule dessous', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const page = await get('/saveurs-du-monde/buffet-indien');
    const i = page.indexOf('Nos buffets');
    for (const f of IF.FORMULES) assert.ok(page.indexOf(`/saveurs-du-monde/${f.slug}"`) > i, f.slug);
    assert.match(page, /Apéro Bollywood<span class="formule">10 pièces cocktail par personne/);
    assert.match(page, /Nuit des Maharajas<span class="formule">Assiette tandoori/);
    assert.match(page, /Voyage à Bombay<span class="formule">Entrée \+ plat ou plat \+ dessert</);
    assert.match(page, /Délices de Delhi<span class="formule">Entrée \+ plat \+ dessert</);
    assert.doesNotMatch(page, />Buffet indien<span class="formule">/);
    assert.ok(page.indexOf('/saveurs-du-monde/buffet-indien-entree-plat-dessert"') > i, 'adresse gardée');
    const fiche = await get('/saveurs-du-monde/buffet-indien-nuit-des-maharajas');
    assert.match(fiche, /42,90/); assert.match(fiche, /Agneau madras/); assert.match(fiche, /tandoori/);
  } finally { srv.close(); }
});
