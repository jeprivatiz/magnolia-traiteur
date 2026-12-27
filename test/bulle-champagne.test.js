'use strict';
/* Bulle « Champagne André Diligent » sur l'accueil et dans la fenêtre Recherche (Jean-Luc, 2026-12-27) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const silence = { log() {}, warn() {}, error() {}, info() {} };
const LIEN = '/boissons/champagne-andre-diligent';

test('bulle posée une fois après les fruits de mer, les autres gardées ; retirée au back-office, elle ne revient pas', async () => {
  const { createApp } = require('../server/index');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), F = path.join(dir, 'db.json');
  const env = { DB_FILE: F, UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const bulles = async () => {
    const app = await createApp({ env, noTimers: true, log: silence });
    const srv = app.listen(0);
    try {
      const h = await (await fetch(`http://127.0.0.1:${srv.address().port}/`)).text();
      await new Promise(ok => setTimeout(ok, 800)); /* écriture du fichier */
      return [...h.matchAll(/<div class="chips sugg [^"]*">(.*?)<\/div>/g)].map(m => [...m[1].matchAll(/href="([^"]*)">([^<]*)</g)].map(x => [x[2].replace(/\s/g, ' '), x[1]]));
    } finally { srv.close(); }
  };
  const regler = (liste, drapeau) => {
    const db = JSON.parse(fs.readFileSync(F, 'utf8')), d = db['site/reglages'].data;
    d.accueil.suggestions = liste; if (!drapeau) delete d.bullesAccueil9;
    fs.writeFileSync(F, JSON.stringify(db));
  };
  const neuf = await bulles();
  assert.equal(neuf.length, 2, 'accueil + fenêtre Recherche');
  for (const l of neuf) assert.equal(l.filter(x => x[1] === LIEN).length, 1);
  const avant = [{ label: 'Paëlla', lien: '/p' }, { label: 'Plateau de fruits de mer', lien: '/grand-large' }, { label: 'DJ', lien: '' }, 'Ma bulle'];
  regler(avant, false);
  for (const l of await bulles()) {
    assert.deepEqual(l.map(x => x[0]), ['Paëlla', 'Plateau de fruits de mer', 'Champagne André Diligent', 'DJ', 'Ma bulle']);
    assert.equal(l[2][1], LIEN);
  }
  regler(avant, true);
  for (const l of await bulles()) assert.ok(!l.some(x => x[1] === LIEN));
});
