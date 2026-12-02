/* Buffet indien (Jean-Luc, 2026-12-02) : plus de « 2 choix maximum » sur entrées, plats, accompagnements, desserts ;
   5 portions minimum par choix ; 4 accompagnements ajoutés aux 2 riz. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { FileStore } = require('../server/store');
const { seed, initSousRubriques } = require('../server/seed');

test('Buffet indien : choix sans maximum, 5 portions minimum, 6 accompagnements', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indien-'));
  const store = new FileStore(path.join(dir, 'store.json'));
  const log = { log() {}, warn() {}, error() {} };
  await seed(store, { log });
  await initSousRubriques(store, { log });
  for (const slug of ['buffet-indien-entree-plat-dessert', 'buffet-indien-entree-plat-ou-plat-dessert']) {
    const p = await store.get('produits/' + slug);
    for (const id of ['entrees', 'plats', 'accompagnements', 'desserts']) {
      const g = p.groupes.find(x => x.id === id);
      if (!g) continue;
      assert.strictEqual(g.max, null, `${slug} ${id} : plus de maximum`);
      assert.strictEqual(g.mode, 'quantites');
      assert.strictEqual(g.minParVariete, 5);
      assert.doesNotMatch(g.titre, /choix maximum/);
    }
    const acc = p.groupes.find(x => x.id === 'accompagnements');
    assert.strictEqual(acc.options.length, 6, acc.options.map(o => o.label).join(', '));
    assert.match(acc.titre, /accompagnements/i);
    assert.ok(p.groupes.find(x => x.id === 'options').facultatif, 'le naan au fromage reste facultatif');
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
