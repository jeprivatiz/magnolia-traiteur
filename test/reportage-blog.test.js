'use strict';
/* Brouillon de blog automatique (Jean-Luc, 2026-12-12) : « que les photos faites aillent directement dans la partie blog reportage
   et que le blog soit pré-rempli avec les photos qui arrivent ». Jamais publié tout seul. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('reportage photo → brouillon de blog pré-rempli, photos ajoutées au fur et à mesure, jamais publié', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://essai.test' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const chef = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, j, t }; };
  const store = app.locals.store;
  let n = 0;
  const photo = async (t, cle) => { const b = Buffer.alloc(5000, ++n); b[0] = 0xFF; b[1] = 0xD8; const fd = new FormData(); fd.append('cle', cle); fd.append('prisLe', new Date().toISOString()); fd.append('photo', new Blob([b], { type: 'image/jpeg' }), cle + '.jpg'); return fetch(base + '/api/photos/' + t, { method: 'POST', headers: { 'x-mg': '1' }, body: fd }).then(x => x.json()); };
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const c = await chef('/api/admin/photo-prestation/libre', { method: 'POST', body: { motif: 'Événement anniversaire', client: 'Sophie MARTIN', date: auj, lieu: 'Péniche Le Calife', cp: '75006', ville: 'Paris', debut: '19 h', fin: '23 h' } });
    const id = c.j.id;
    const e = await chef(`/api/admin/photo-prestation/${id}/envoyer`, { method: 'POST', body: { nom: 'Romain GOUJON', tel: '06 22 22 22 22' } });
    const t = e.j.photo.lien.split('/photos/')[1];
    assert.equal((await chef('/api/admin/photo-prestation/' + id)).j.blog, null, 'pas de brouillon avant la 1re photo');
    assert.equal((await store.list('blog')).filter(d => d.data.reportageId === id).length, 0);

    /* 1re photo → brouillon créé */
    await photo(t, 'avant1');
    let g = (await chef('/api/admin/photo-prestation/' + id)).j;
    assert.ok(g.blog, 'brouillon créé'); assert.equal(g.blog.statut, 'brouillon'); assert.equal(g.blog.photos, 1);
    let a = (await chef('/api/admin/blog/' + g.blog.id)).j;
    assert.equal(a.statut, 'brouillon'); assert.equal(a.reportageId, id);
    assert.equal(a.categorie, 'particulier'); assert.equal(a.typeEvenement, 'Anniversaire'); assert.equal(a.dateEvenement, auj);
    assert.equal(a.lieu, 'Péniche Le Calife, Paris'); assert.match(a.titre, /^Reportage photo · Sophie MARTIN · /);
    assert.match(a.notes, /Sophie MARTIN/); assert.match(a.notes, /Péniche Le Calife/); assert.match(a.notes, /Romain GOUJON/);
    assert.equal(a.photos.length, 1); assert.match(a.photos[0].src, /^\/media\/pp-.*avant1/);
    assert.ok(!(await chef('/api/admin/blog')).j.articles.find(x => x.id === g.blog.id).publieLe, 'jamais publié');

    /* les photos suivantes s'ajoutent, sans doublon ni second brouillon */
    await photo(t, 'apres1'); await photo(t, 'staff');
    a = (await chef('/api/admin/blog/' + g.blog.id)).j;
    assert.equal(a.photos.length, 3);
    assert.equal((await store.list('blog')).filter(d => d.data.reportageId === id).length, 1);

    /* une photo retirée du brouillon par l'équipe n'y revient pas ; une photo refaite remplace l'ancienne à sa place */
    const sansStaff = a.photos.filter(p => !/staff/.test(p.src));
    assert.equal((await chef('/api/admin/blog/' + a.id, { method: 'PUT', body: { ...a, photos: sansStaff, titre: 'Mon titre corrigé' } })).status, 200);
    const ancienne = a.photos[0].src;
    await photo(t, 'avant1'); await photo(t, 'pendant1');
    a = (await chef('/api/admin/blog/' + a.id)).j;
    assert.equal(a.titre, 'Mon titre corrigé', 'le texte de l’équipe n’est pas touché'); assert.equal(a.reportageId, id, 'lien gardé après enregistrement');
    assert.ok(!a.photos.some(p => /staff/.test(p.src)), 'photo retirée pas remise');
    assert.ok(!a.photos.some(p => p.src === ancienne)); assert.match(a.photos[0].src, /avant1/, 'photo refaite à sa place');
    assert.equal(a.photos.length, 3); assert.match(a.photos[2].src, /pendant1/);
    assert.equal(a.statut, 'brouillon');

    /* publié par l'équipe : plus rien n'est ajouté */
    await chef('/api/admin/blog/' + a.id, { method: 'PUT', body: { ...a, statut: 'publie', sections: [{ titre: '', texte: 'Un très beau buffet.' }] } });
    await photo(t, 'pendant2');
    const pub = (await chef('/api/admin/blog/' + a.id)).j;
    assert.equal(pub.statut, 'publie'); assert.equal(pub.photos.length, 3);

    /* effacé par l'équipe : pas recréé à la photo suivante ; le bouton du back-office le recrée */
    await chef('/api/admin/blog/' + a.id, { method: 'DELETE' });
    await photo(t, 'choix1');
    assert.equal((await store.list('blog')).filter(d => d.data.reportageId === id).length, 0);
    assert.equal((await chef('/api/admin/photo-prestation/' + id)).j.blog, null);
    const r = await chef(`/api/admin/photo-prestation/${id}/blog`, { method: 'POST', body: {} });
    assert.equal(r.status, 200, r.t); assert.equal(r.j.blog.statut, 'brouillon');
    const a2 = (await chef('/api/admin/blog/' + r.j.blog.id)).j;
    assert.equal(a2.photos.length, 6, 'toutes les photos du reportage'); assert.notEqual(a2.slug, pub.slug);
  } finally { srv.close(); }
});
