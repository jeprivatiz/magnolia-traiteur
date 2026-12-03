'use strict';
/* Plateaux repas (Jean-Luc, 2026-12-03) : plat 200 g (antillais 250 g), accompagnement 300 g, affichés aux clients ;
   fiches techniques mises au même grammage. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const G = require('../server/plateaux-grammages');

test('lignes de composition', () => {
  assert.equal(G.ligneAvecPoids('- **Plat, à réchauffer 2 minutes** : colombo de poulet mijoté aux épices créoles, et son riz (340 g)', 250).ligne,
    '- **Plat, à réchauffer 2 minutes** : colombo de poulet mijoté aux épices créoles (250 g), et son riz (300 g)');
  assert.equal(G.ligneAvecPoids('- **Plat au choix** : poulet tikka massala ou poulet korma', 200).ligne, '- **Plat au choix** : poulet tikka massala ou poulet korma (200 g)');
  assert.equal(G.ligneAvecPoids('- **Accompagnement au choix** : riz au safran ou cheese naan (pain au fromage)', 200).ligne,
    '- **Accompagnement au choix** : riz au safran (300 g) ou cheese naan (pain au fromage)');
  assert.ok(G.ligneAvecPoids('- **Plat** : une recette tapée à la main', 200).autre, 'texte inconnu : laissé et signalé');
  assert.equal(G.ligneAvecPoids('- **Dessert** : tiramisu', 200), null);
  assert.equal(G.ligneAvecPoids('- **Plat au choix** : poulet au curry (200 g)', 200), null, 'déjà fait');
  assert.equal(G.platDe({ origine: 'antillais' }), 250);
  assert.equal(G.platDe({ origine: 'chinois' }), 200);
});

test('plateaux : composition, choix, fiches techniques, page produit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-plg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const store = app.locals.store;
    const sp = async id => (await store.get('produits/' + id)).sousPhoto.join('\n');
    assert.match(await sp('plateau-repas-soleil-accras'), /créoles \(250 g\), et son riz \(300 g\)/);
    assert.match(await sp('plateau-repas-bistrot-du-chef'), /forestière \(200 g\), écrasé de pommes de terre \(300 g\)/);
    assert.match(await sp('plateau-repas-jardin-de-canton'), /citron \(200 g\)\n- \*\*Accompagnement au choix\*\* : riz cantonais ou nouilles sautées aux légumes \(300 g\)/);
    const canton = await store.get('produits/plateau-repas-jardin-de-canton');
    assert.deepEqual(canton.groupes.filter(g => /^votre (plat|accomp)/i.test(g.titre)).map(g => g.titre), ['Votre plat (200 g)', 'Votre accompagnement (300 g)']);
    const ft = await store.get('fichesTechniques/plateau-repas-soleil-accras');
    const plat = ft.elements.find(e => /^plat/i.test(e.titre));
    assert.equal(plat.grammes, 550);
    assert.match(plat.nom, /plat 250 g \+ accompagnement 300 g/);
    const fc = await store.get('fichesTechniques/plateau-repas-jardin-de-canton');
    assert.ok(fc.elements.filter(e => /^accomp/i.test(e.titre)).every(e => e.grammes === 300));
    assert.ok(fc.elements.filter(e => /^plat/i.test(e.titre)).every(e => e.grammes === 200));
    const ind = await store.get('produits/plateau-repas-palais-de-jaipur');
    assert.deepEqual(ind.groupes.find(g => g.id === 'accompagnement').options.map(o => o.label), ['Riz au safran', 'Riz pulao (riz aux petits pois)', 'Cheese naan']);
    assert.ok(ind.sousPhoto.includes('- **Accompagnement au choix** : riz au safran (300 g), riz pulao, riz aux petits pois (300 g) ou cheese naan (pain au fromage)'));
    assert.equal((await store.get('fichesTechniques/plateau-repas-palais-de-jaipur')).elements.find(e => /pulao/i.test(e.nom)).grammes, 300);
    assert.equal(await G.rizPulao(store), false);
    /* deuxième démarrage : rien ne change */
    assert.equal(await G.plateauxGrammages(store), false);
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.slug === 'plateau-repas-bistrot-du-chef');
    const html = await (await fetch(`${base}/${p.rubrique}/${p.slug}`)).text();
    assert.match(html, /forestière \(200 g\), écrasé de pommes de terre \(300 g\)/);
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
