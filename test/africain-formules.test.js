'use strict';
/* Gamme de 4 buffets africains (Jean-Luc, 2026-12-07) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AF = require('../server/africain-formules');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('3 nouveaux buffets africains : prix en gamme, photos locales, pas de minimum par choix', () => {
  assert.deepEqual(AF.FORMULES.map(f => f.prixCents), [1890, 3490, 4690]);
  for (const f of AF.FORMULES) {
    assert.match(f.photos[0][0], /africain-buffets\/buffet-/, 'photo de buffet en tête');
    for (const [src] of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', src)), src);
    for (const g of f.groupes) {
      if (g.mode === 'quantites') assert.equal(g.minParVariete, 1, f.slug + ' ' + g.id);
      for (const o of g.options) for (const src of o.photos || []) assert.ok(fs.existsSync(path.join(__dirname, '../public', src)), src);
    }
    assert.doesNotMatch(f.titre, / · |-\s/);
  }
});

test('prix d’achat calculé depuis les fiches, rien si une fiche n’en a pas', () => {
  const f = AF.FORMULES[0];
  const tout = AF.coutBuffet(f, () => 300);
  assert.ok(tout.cout > 0 && tout.manque.length === 0);
  const trou = AF.coutBuffet(f, s => (s === 'puff-puff' ? null : 300));
  assert.equal(trou.cout, null); assert.deepEqual(trou.manque, ['puff-puff']);
});

test('les 4 buffets sont dans « Nos buffets » de la page africaine, gérables au back-office', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const page = await get('/saveurs-du-monde/buffet-africain');
    const i = page.indexOf('Nos buffets');
    assert.ok(i > 0);
    for (const f of AF.FORMULES) assert.ok(page.indexOf(`/saveurs-du-monde/${f.slug}"`) > i, f.slug);
    assert.match(page, /Maquis d’Abidjan<span class="formule">Plat \+ accompagnement \+ dessert/);
    assert.match(page, /Soleil de Dakar<span class="formule">Entrée \+ plat ou plat \+ dessert/);
    assert.match(page, /Festin de Douala<span class="formule">/);
    assert.match(page, /Le Grand Baobab<span class="formule">Excellence/);
    assert.doesNotMatch(page, />Buffet africain<span class="formule">/);
    const fiche = await get('/saveurs-du-monde/buffet-africain-le-grand-baobab');
    assert.match(fiche, /46,90/); assert.match(fiche, /Curry d’agneau/); assert.match(fiche, /Minimum : 10 personnes|dès 10 personnes/);
  } finally { srv.close(); }
});
