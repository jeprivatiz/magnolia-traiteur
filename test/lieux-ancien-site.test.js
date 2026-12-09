'use strict';
/* Lieux de l'ancien site magnoliatraiteur.fr (Jean-Luc, 2026-12-09) : tous présents une seule fois, avec photos,
   critères de recherche, autres noms reconnus par la Boîte mail et tarif TTC converti en HT pour le devis. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('lieux de l’ancien site : importés une fois, sans doublon', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const BM = require('../server/boite-mail');
  const { importerLieuxAncienSite } = require('../server/seed');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const A = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'lieux-ancien-site.json'), 'utf8'));
    const c = await app.locals.catalogue.get();
    const vis = c.lieux.filter(l => l.statut !== 'masque');
    const cle = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    assert.equal(new Set(vis.map(l => cle(l.nom))).size, vis.length, 'aucun nom en double');
    assert.ok(vis.length >= 61, 'au moins les 60 lieux de l’ancien site + la Petite Péniche de Sèvres : ' + vis.length);
    for (const slug of Object.keys(A)) assert.ok(vis.some(l => l.slug === slug), 'lieu présent : ' + slug);
    for (const l of vis) {
      if (A[l.slug]?.photos) assert.ok(l.photos.length >= 3, 'photos : ' + l.slug);
      assert.ok(l.type && l.departement, 'type et département : ' + l.slug);
      for (const p of l.photos.filter(p => p.startsWith('/site/c/lieux/ancien-'))) assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', p)), p);
    }
    const abysse = vis.find(l => l.slug === 'peniche-abysse');
    assert.equal(abysse.prixTexte, 'À partir de 2 388 € TTC');
    assert.equal(BM.prixLieuCents(abysse), 199000, 'prix HT sur le devis');
    assert.equal(BM.prixLieuCents({ prixTexte: '1 500 €' }), 150000, 'les anciens tarifs ne changent pas');
    assert.equal(BM.trouverLieu(c.lieux, 'Péniche Ganesha')?.slug, 'la-peniche-serenite');
    assert.equal(BM.trouverLieu(c.lieux, 'Bateau Tennessee')?.slug, 'le-nashville');
    const page = await (await fetch(base + '/lieux/peniche-abysse')).text();
    assert.match(page, /Péniche Abysse/); assert.match(page, /2 388 € TTC/);
    assert.ok(!/stéphanie|#oscar|serveur vocal/i.test(page), 'aucune note interne de l’ancien site');
    assert.equal((await importerLieuxAncienSite(app.locals.store || { get: async () => ({ lieuxAncienSite1: true }) })).fait, false, 'une seule fois');
  } finally { srv.close(); }
});
