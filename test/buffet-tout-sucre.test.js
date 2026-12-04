'use strict';
/* Buffet tout sucré (Jean-Luc, 2026-12-04) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/buffet-tout-sucre');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Buffet tout sucré : 23,90 €, 10 personnes, 8 pièces, 4 animations, photos locales présentes', () => {
  assert.equal(B.PRIX, 2390);
  assert.equal(B.MIN, 10);
  assert.equal(B.PIECES, 8);
  assert.deepEqual(B.ANIMATIONS.map(a => a[1]), ['Fontaine à chocolat', 'Barbe à papa', 'Churros', 'Gaufres']);
  for (const p of B.PHOTOS_DEBUT) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
});

test('Buffet tout sucré : dans Cocktails & buffets ET Animations sucrées, liste déroulante, jamais pris comme repas', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/cocktails-buffets'), /href="\/cocktails-buffets\/buffet-tout-sucre"/);
    assert.match(await get('/douceurs'), /href="\/cocktails-buffets\/buffet-tout-sucre"/);
    const fiche = await get('/cocktails-buffets/buffet-tout-sucre');
    assert.match(fiche, /Buffet tout sucré/);
    assert.match(fiche, /23,90/);
    assert.doesNotMatch(fiche, /23,90 € – 23,90 €/);
    const js = fs.readFileSync(path.join(__dirname, '../public/js/site.js'), 'utf8');
    assert.match(js, /select data-gsel/);
    /* le compositeur ne propose jamais un buffet de desserts comme repas */
    const CF = require('../server/composer-francais');
    const L = [{ slug: B.SLUG, titre: B.NOM, prixCents: B.PRIX, unite: 'personne', statut: 'visible', dessertSeul: true, ordre: 1 },
      { slug: 'buffet-des-traditions', titre: 'Buffet des traditions', prixCents: 3289, unite: 'personne', statut: 'visible', ordre: 2 }];
    const c = { byRub: new Map([['cocktails-buffets', L]]) };
    assert.deepEqual(CF.formules(c, 'buffet').map(p => p.slug), ['buffet-des-traditions']);
  } finally { srv.close(); }
});
