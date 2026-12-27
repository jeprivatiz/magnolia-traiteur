'use strict';
/* Fiches : aucun texte entre le paiement en plusieurs fois et la quantité, tout est sous la photo (Jean-Luc, 2026-12-27) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const F = require('../server/fiches-sans-texte');

test('reprise : infos utiles ajoutées sous la photo une seule fois, ancien texte gardé', async () => {
  const docs = new Map([
    ['produits/corbeille-prestige', { slug: 'corbeille-prestige', description: ['Long texte'], sousPhoto: ['Élégante.'] }],
    ['produits/mini-bokit-garni-morue', { slug: 'mini-bokit-garni-morue', sousPhoto: ['À commander 72 h à l’avance.'] }],
    ['produits/barman', { slug: 'barman', description: ['Texte'], sousPhoto: [] }],
  ]);
  const store = { get: async k => docs.get(k) || null, set: async (k, v) => { docs.set(k, v); } };
  assert.equal(await F.completerSousPhoto(store), 2);
  const c = docs.get('produits/corbeille-prestige');
  assert.deepEqual(c.sousPhoto, ['Élégante.', '', ...F.AJOUTS['corbeille-prestige']]);
  assert.deepEqual(c.description, ['Long texte']); /* retour en arrière possible */
  assert.deepEqual(docs.get('_migr/fichesSansTexte').avant['corbeille-prestige'], ['Élégante.']);
  assert.match(docs.get('produits/mini-bokit-garni-morue').sousPhoto[0], /4 jours à l’avance/);
  docs.set('produits/corbeille-prestige', { ...c, sousPhoto: ['Retapé'] });
  assert.equal(await F.completerSousPhoto(store), 0);
  assert.deepEqual(docs.get('produits/corbeille-prestige').sousPhoto, ['Retapé']);
  assert.deepEqual(F.texteSousPhoto({ sousPhoto: [''], description: ['Texte'] }), ['Texte']);
  assert.deepEqual(F.texteSousPhoto({ extrait: 'Court' }), ['Court']);
});

test('site : toutes les fiches et tous les lieux sans texte à droite, quantité et choix gardés', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const U = [...(await get('/sitemap.xml')).matchAll(/<loc>([^<]+)/g)].map(m => new URL(m[1]).pathname).filter(u => u.split('/').length === 3);
    let n = 0;
    for (const u of U) {
      const h = await get(u), i = h.indexOf('<div class="fiche-info">');
      if (i < 0) continue;
      n++;
      assert.ok(!h.includes('<p class="desc">'), u);
      if (!u.startsWith('/lieux/')) assert.match(h.slice(0, i), /class="sous-photo"/, u);
    }
    assert.ok(n > 400, 'fiches vues : ' + n);
    const c = await get('/douceurs/corbeille-love');
    assert.match(c, /class="conf"/); assert.match(c, /7 kg/);
  } finally { srv.close(); }
});
