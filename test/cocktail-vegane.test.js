'use strict';
/* Cocktail végane, 14 pièces (Jean-Luc, 2026-12-09) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../server/cocktail-vegane');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Cocktail végane : 36,90 € TTC, achat 25 € HT, végan, allergènes, 12 salées + 2 sucrées', () => {
  const f = C.fiche({ min: 10, unite: 'personne', ordre: 5, regles: { packs: true } }, null, '2026-12-09T00:00:00Z');
  assert.equal(f.prixCents, 3690);
  assert.equal(f.coutCents, 2750);
  assert.equal(f.regime, 'vegan');
  assert.equal(f.min, 10);
  assert.equal(f.ordre, 5.1);
  assert.deepEqual(f.regles, { packs: true });
  assert.ok(!f.allergenes.includes('Lait') && !f.allergenes.includes('Œufs'));
  assert.equal(f.sections[0].items.length, 6);
  assert.deepEqual(f.sections[1].items, ['Mini-cupcakes', 'Salades de fruits de saison']);
  assert.doesNotMatch(JSON.stringify(f), /température|non précisée/i);
});

test('Cocktail végane : visible dans Produits végétariens et véganes, fiche en ligne, grille des plateaux', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const rub = await get('/traiteur-vegetarien-vegan');
    assert.match(rub, /href="\/traiteur-vegetarien-vegan\/cocktail-vegane-14-pieces"/);
    const r = await fetch(base + '/traiteur-vegetarien-vegan/cocktail-vegane-14-pieces');
    assert.equal(r.status, 200);
    const fiche = await r.text();
    assert.match(fiche, /Cocktail végane \(14 pièces\)/);
    assert.match(fiche, /36,90/);
    assert.match(fiche, /Chaussons poireaux-curry/);
    assert.match(fiche, /Houmous maison/);
    assert.match(fiche, /pexels-photo-17369181/);
    assert.doesNotMatch(fiche, /27,50 €/); /* prix d achat jamais montré */
    const PM = require('../server/plateaux-metro');
    if (PM.estFormule) assert.ok(PM.estFormule({ titre: 'Cocktail végane (14 pièces)', rubrique: 'traiteur-vegetarien-vegan' }));
  } finally { srv.close(); }
});
