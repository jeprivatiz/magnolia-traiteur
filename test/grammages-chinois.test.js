'use strict';
/* Buffet chinois (Jean-Luc, 2026-12-03) : plats 200 g, accompagnements 300 g dans la case Contenu, affichés aux clients ;
   entrées non touchées ; un contenu déjà différent est laissé et signalé. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { grammageCible } = require('../server/grammages-chinois');

test('grammageCible : règles', () => {
  const b = { sous: 'buffet-chinois', unite: 'portion' };
  assert.deepEqual(grammageCible({ ...b, titre: 'Poulet au curry', contenuPortion: '250 g' }), { g: '200 g', change: true });
  assert.deepEqual(grammageCible({ ...b, titre: 'Riz cantonais', contenuPortion: '' }), { g: '300 g', change: true });
  assert.deepEqual(grammageCible({ ...b, titre: 'Poulet au curry', contenuPortion: '6 morceaux' }), { g: '200 g', change: false, autre: '6 morceaux' });
  assert.equal(grammageCible({ ...b, titre: 'Nems aux crevettes', contenuPortion: '' }), null);
  assert.equal(grammageCible({ sous: 'buffet-indien', titre: 'Poulet au curry' }), null);
});

test('Buffet chinois : 200 g / 300 g en base et sur la page produit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-chg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const c = await app.locals.catalogue.get();
    const P = slug => c.produits.find(x => x.slug === slug);
    assert.equal(P('poulet-au-curry-chinois').contenuPortion, '200 g');
    assert.equal(P('canard-laque-chinois').contenuPortion, '200 g');
    assert.equal(P('riz-cantonais-chinois').contenuPortion, '300 g');
    assert.equal(P('nouilles-sautees-aux-legumes-chinois').contenuPortion, '300 g');
    assert.equal(P('nems-au-poulet-chinois').contenuPortion || '', '');
    const p = P('poulet-au-curry-chinois');
    const html = await (await fetch(`${base}/${p.rubrique}/${p.slug}`)).text();
    assert.match(html, /portion <strong class="portion">de 200 g<\/strong>/);
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
