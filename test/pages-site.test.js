'use strict';
/* Pages du site activées / désactivées (Back-office › Pages du site, Jean-Luc 2026-12-07) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('une page désactivée disparaît des menus et mène à l’accueil, l’équipe la voit encore', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const api = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r; };
  try {
    /* sans connexion : refusé */
    assert.equal((await api('/api/admin/pages-site', { method: 'POST', body: { chemin: '/entreprises', actif: false } })).status, 401);
    await api('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const e0 = await (await api('/api/admin/pages-site')).json();
    assert.ok(e0.pages.some(p => p.chemin === '/entreprises' && p.actif));
    assert.ok(e0.univers.some(p => p.chemin === '/lieux' && p.actif));
    let h = await (await fetch(base + '/')).text();
    assert.match(h, /href="\/entreprises"/); assert.match(h, /href="\/lieux"/);

    for (const chemin of ['/entreprises', '/lieux', '/maison']) assert.equal((await api('/api/admin/pages-site', { method: 'POST', body: { chemin, actif: false } })).status, 200);
    const e1 = await (await api('/api/admin/pages-site')).json();
    assert.equal(e1.pages.find(p => p.chemin === '/entreprises').actif, false);
    assert.equal(e1.univers.find(p => p.chemin === '/lieux').actif, false);

    for (const u of ['/', '/boutique', '/contact', '/cocktails-buffets']) {
      h = await (await fetch(base + u)).text();
      assert.doesNotMatch(h, /href="\/entreprises"/, u + ' sans lien Entreprises');
      assert.doesNotMatch(h, /href="\/lieux(\/[^"]*)?"/, u + ' sans lien Lieux');
      assert.doesNotMatch(h, /href="\/maison"/, u + ' sans lien La maison');
      assert.match(h, /href="\/temoignages"/, u + ' : les autres pages restent');
    }
    const c = await app.locals.catalogue.get();
    const lieu = c.lieux[0];
    for (const u of ['/entreprises', '/traiteur-entreprise', '/maison']) {
      const r = await fetch(base + u, { redirect: 'manual' });
      assert.equal(r.status, 302, u); assert.equal(r.headers.get('location'), '/', u);
    }
    /* univers masqué (Lieux) : page introuvable, comme avant */
    for (const u of ['/lieux', lieu ? '/lieux/' + lieu.slug : '/lieux']) assert.equal((await fetch(base + u, { redirect: 'manual' })).status, 404, u);
    /* l'équipe connectée la voit encore avec « Voir » (?apercu) */
    const r = await api('/entreprises?apercu');
    assert.equal(r.status, 200); assert.match(await r.text(), /Aperçu de l’équipe/);
    /* recherche et plan du site */
    const sm = await (await fetch(base + '/sitemap.xml')).text();
    assert.doesNotMatch(sm, /\/lieux</); assert.doesNotMatch(sm, /\/maison</);
    const rech = await (await fetch(base + '/api/recherche?q=la%20maison')).json();
    assert.ok(!rech.resultats.some(x => x.href === '/maison'));

    /* réactivée : tout revient */
    for (const chemin of ['/entreprises', '/lieux', '/maison']) await api('/api/admin/pages-site', { method: 'POST', body: { chemin, actif: true } });
    h = await (await fetch(base + '/')).text();
    assert.match(h, /href="\/entreprises"/); assert.match(h, /href="\/lieux"/); assert.match(h, /href="\/maison"/);
    assert.equal((await fetch(base + '/entreprises', { redirect: 'manual' })).status, 200);
  } finally { srv.close(); }
});
