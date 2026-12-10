'use strict';
/* QR codes de la brochure jamais dans le vide (Jean-Luc, 2026-12-10) : fiche renommée → sa nouvelle page ;
   fiche masquée ou supprimée → la page de sa spécialité / de son univers avec le bandeau « n'est plus proposé ». */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('QR code de la brochure : fiche renommée, masquée ou supprimée', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const loc = async k => (await fetch(base + '/b/' + k, { redirect: 'manual' })).headers.get('location');
  const store = app.locals.store, cat = app.locals.catalogue;
  const attendre = ms => new Promise(r => setTimeout(r, ms));
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* la mémoire des adresses est notée dès le démarrage */
    const mem = (await store.get('site/qrMemoire')).slugs;
    assert.ok(Object.keys(mem).length > 300, 'toutes les fiches notées');
    assert.equal(mem['grand-cocktail-magnolia'].rubrique, 'cocktails-buffets');

    /* 1. fiche visible : sa page, comme avant */
    assert.equal(await loc('grand-cocktail-magnolia'), '/cocktails-buffets/grand-cocktail-magnolia');

    /* 2. fiche renommée (adresse changée) : l'ancien QR code retrouve la nouvelle page */
    const d = (await store.list('produits')).find(x => x.data.slug === 'grand-cocktail-magnolia');
    await store.set('produits/' + d.id, { ...d.data, slug: 'grand-cocktail-magnolia-2027' }); cat.invalidate();
    assert.equal(await loc('grand-cocktail-magnolia'), '/cocktails-buffets/grand-cocktail-magnolia-2027');
    await store.set('produits/' + d.id, d.data); cat.invalidate();

    /* 3. fiche masquée : la page de sa rubrique + bandeau */
    const e = (await store.list('produits')).find(x => x.data.slug === 'enceinte-bose-l1-pro');
    await store.set('produits/' + e.id, { ...e.data, statut: 'masque' }); cat.invalidate();
    const l3 = await loc('enceinte-bose-l1-pro');
    assert.match(l3, /^\/musique-animations(\/[a-z0-9-]+)?\?retire=/);
    assert.match(decodeURIComponent(l3), /retire=Enceinte Bose L1/);
    await store.set('produits/' + e.id, e.data); cat.invalidate();

    /* 4. fiche supprimée au back-office : toujours sa rubrique, même plus tard */
    const s = (await store.list('produits')).find(x => x.data.slug === 'grand-cocktail-magnolia');
    assert.equal((await call('/api/admin/actions/produits/supprimer', { method: 'POST', body: { ids: [s.id] } })).status, 200);
    await attendre(400);
    const l4 = await loc('grand-cocktail-magnolia');
    assert.match(l4, /^\/cocktails-buffets(\/[a-z0-9-]+)?\?retire=/, l4);
    /* une fiche supprimée puis renommée par la suite ne perd pas son adresse (la mémoire n'oublie rien) */
    await (require('../server/qr-memoire').memoriser(store));
    assert.equal((await store.get('site/qrMemoire')).slugs['grand-cocktail-magnolia'].rubrique, 'cocktails-buffets');

    /* 5. la page d'arrivée fonctionne avec ?retire (le bandeau est posé par site.js) */
    const r5 = await fetch(base + l4);
    assert.equal(r5.status, 200);

    /* 6. adresse inconnue : la recherche de la boutique, comme avant */
    assert.equal(await loc('xyz-inconnu'), '/boutique?q=xyz%20inconnu');
  } finally { srv.close(); }
});
