'use strict';
/* Anciennes adresses du site WordPress (server/ancien-site.js) : chacune renvoie (301) vers une page qui existe. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../server/ancien-site');

test('anciennes adresses : redirection 301 vers une page en 200', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const anciennes = [...Object.keys(A.PAGES).map(u => u + '/'), '/lieu/', '/lieu/boreas/', '/lieu/le-reve-en-seine/', '/lieu/inconnu/', '/entreprise/lcl/', '/temoignage/742/',
      '/saveurs-du-monde/buffet-antillais/contact/', '/saveurs-du-monde/buffet-antillais/menu-antillais', '/saveurs-du-monde/buffet-antillais/a/b/c/',
      '/localisation/1-paris/', '/evenement/mariage/', '/criteres/piscine/', '/category/roof-top/', '/tag/evjf/', '/options/promotions/'];
    const ko = [];
    for (const u of anciennes) {
      const r = await fetch(base + u, { redirect: 'manual' });
      if (r.status !== 301) { ko.push(`${u} : ${r.status}`); continue; }
      const loc = r.headers.get('location');
      const r2 = await fetch(new URL(loc, base));
      if (r2.status !== 200) ko.push(`${u} → ${loc} : ${r2.status}`);
    }
    assert.deepEqual(ko, []);
    /* les pages identiques restent servies telles quelles */
    for (const u of ['/', '/contact/', '/temoignages/', '/lieux/', '/mentions-legales']) assert.equal((await fetch(base + u, { redirect: 'manual' })).status, 200, u);
  } finally { srv.close(); }
});

test('fiche disparue : on mène à sa rubrique', () => {
  const c = { bySlug: new Map(), rubriques: [], lieux: [] };
  assert.equal(A.verifiee('/boissons/vin-inconnu', c), '/boissons');
});
