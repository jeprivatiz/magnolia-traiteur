/* Plateau Palais de l’Himalaya (Jean-Luc, 2026-12-02) : photo principale gardée, 7 photos HD ajoutées (les 13 floues retirées) à la galerie, fichiers présents. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { FileStore } = require('../server/store');
const { seed, initSousRubriques } = require('../server/seed');
const { initPlateauxRepas, INDIEN_SLUG, HIMALAYA_GALERIE } = require('../server/plateaux-repas');

test('Palais de l’Himalaya : galerie complétée, photo principale en tête', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'himalaya-'));
  const store = new FileStore(path.join(dir, 'store.json'));
  const log = { log() {}, warn() {}, error() {} };
  await seed(store, { log });
  await initSousRubriques(store, { log });
  await initPlateauxRepas(store);
  /* une fiche déjà en ligne avec les anciennes photos floues : elles partent, la principale reste */
  const av = await store.get('produits/' + INDIEN_SLUG);
  await store.set('produits/' + INDIEN_SLUG, { ...av, photos: [av.photos[0], { src: '/site/c/plateaux-repas/himalaya/momos.webp', alt: 'x' }] });
  await store.delete('_migr/plateauHimalayaGalerieHD');
  await initPlateauxRepas(store);
  const p = await store.get('produits/' + INDIEN_SLUG);
  assert.strictEqual(HIMALAYA_GALERIE.length, 7);
  const srcs = p.photos.map(ph => ph.src || ph);
  assert.ok(!srcs[0].includes('/himalaya/'), 'la photo principale reste la même');
  for (const ph of HIMALAYA_GALERIE) {
    assert.ok(srcs.includes(ph.src), ph.src);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', ph.src)), 'fichier ' + ph.src);
  }
  assert.ok(!srcs.some(s => s.includes('/himalaya/')), 'anciennes photos retirées');
  assert.strictEqual(new Set(srcs).size, srcs.length, 'aucun doublon');
  await initPlateauxRepas(store);
  assert.strictEqual((await store.get('produits/' + INDIEN_SLUG)).photos.length, p.photos.length, 'une seule fois');
  fs.rmSync(dir, { recursive: true, force: true });
});
