'use strict';
/* Brochure remise à jour pour l'impression Vistaprint (Jean-Luc, 2026-12-10) : nouveaux produits, formules du moins cher
   au plus cher, nombre de pages multiple de 4 en ?vistaprint. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('brochure : nouveautés, ordre par prix, pages par 4 pour Vistaprint', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const h = await (await fetch(base + '/brochure?impression&base=https://exemple.fr')).text();
    for (const s of ['cocktail-signature-magnolia', 'cocktail-vegane-15-pieces', 'menu-bistrot', 'menu-excellence', 'buffet-tout-sucre', 'accueil-cafe-ou-petit-dejeuner-de-base', 'specialites-nepalaises', 'plateaux-repas', 'buffet-italien-nuit-a-venise'])
      assert.match(h, new RegExp(`/b/${s}"`), s + ' dans la brochure');
    const titres = [...h.matchAll(/<h2>([^<]+)<\/h2>/g)].map(m => m[1]);
    const i = t => titres.indexOf(t);
    assert.ok(i('Petit Cocktail Apéritif') < i('Cocktail Signature Magnolia') && i('Cocktail Signature Magnolia') < i('Cocktail Premium Magnolia'), 'cocktails du moins cher au plus cher');
    assert.doesNotMatch(h.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' '), /\d+,\d\d\s*€|Sur devis/i, 'toujours aucun prix');
    const c = await app.locals.catalogue.get();
    assert.match(c.bySlug.get('grand-cocktail-magnolia').photos[0].src, /pexels-photo-36933442/, 'vraie photo en tête du Grand Cocktail');
    assert.match(h, /pexels-photo-36933442/, 'et dans la brochure');
    assert.ok(!c.produits.some(p => JSON.stringify(p.photos || []).includes('canapes-evasion')), 'plus de plateau de studio « photo IA » sur les fiches');
    const pv = await (await fetch(base + '/brochure?impression&vistaprint&base=https://exemple.fr')).text();
    assert.equal((pv.match(/class="pg /g) || []).length % 4, 0, 'multiple de 4 pages pour une brochure agrafée');
  } finally { srv.close(); }
});
