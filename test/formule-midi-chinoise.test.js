'use strict';
/* Formule midi chinoise « Pause Lotus » (Jean-Luc, 2026-12-03) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const F = require('../server/formule-midi-chinoise');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Pause Lotus : prix, choix demandés, photos présentes', () => {
  assert.equal(F.PRIX, 2290);
  assert.equal(F.ACHAT_TTC, 1090);
  assert.ok(F.CHOIX.plat.some(x => /poulet/i.test(x)) && F.CHOIX.plat.some(x => /poisson/i.test(x)));
  assert.deepEqual(F.GROUPES.map(g => g.id), ['entree', 'plat', 'accompagnement', 'dessert']);
  assert.deepEqual(F.CHOIX.entree.map(x => x.slice(0, 2)), ['3 ', '3 ']);
  assert.ok(F.CHOIX.dessert.some(x => /litchis/i.test(x)) && F.CHOIX.dessert.some(x => /salade de fruits/i.test(x)));
  for (const p of F.PHOTOS) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
});

test('Pause Lotus : en ligne dans Plateaux repas, choix et prix sur la fiche', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const page = await (await fetch(base + '/plateaux-repas')).text();
    assert.match(page, new RegExp(`href="/plateaux-repas/${F.SLUG}"`));
    const fiche = await (await fetch(base + '/plateaux-repas/' + F.SLUG)).text();
    assert.match(fiche, /Plateau de Maître Chang/); assert.doesNotMatch(fiche, /Bambou d’Or/);
    assert.match(fiche, /<span class="orig">\(chinois <svg[^>]*drapeau chinois/, 'drapeau chinois dans le titre');
    assert.doesNotMatch(fiche, /Pause Lotus/);
    assert.match(fiche, /Votre plat/);
    assert.match(fiche, /Poulet aux noix de cajou/);
    assert.match(fiche, /Filet de poisson à la sauce aigre-douce/);
    assert.match(fiche, /22,90/);
    assert.match(fiche, /3 bouchées vapeur aux crevettes/);
    assert.match(fiche, /Nouilles sautées aux légumes/);
    assert.match(fiche, /Litchis au sirop/);
    assert.match(fiche, /aigre-douce/);
  } finally { srv.close(); }
});
