'use strict';
/* Bascule magnoliatraiteur.fr (server/domaine.js) : nouveau. mène au nom définitif, sans casser l'API, l'équipe ni le suivi Google Ads. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { avecSuivi } = require('../server/domaine');

async function demarrer(SITE_URL, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', SITE_URL, ...extra }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), port = srv.address().port;
  const get = (host, p, { method = 'GET', cookie = '', body } = {}) => new Promise((ok, ko) => {
    const r = http.request({ port, path: p, method, headers: { host, 'x-mg': '1', ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) } }, x => { let t = ''; x.on('data', d => t += d); x.on('end', () => ok({ code: x.statusCode, h: x.headers, t })); });
    r.on('error', ko); r.end(body ? JSON.stringify(body) : undefined);
  });
  return { srv, get };
}

test('suivi publicitaire gardé dans les renvois', () => {
  assert.equal(avecSuivi('/anniversaire', '/organiser-votre-anniversaire/?gclid=A1&utm_source=google&page=2'), '/anniversaire?gclid=A1&utm_source=google');
  assert.equal(avecSuivi('/lieux?loc=75#carte', '/localisation/1-paris/?gad_source=1'), '/lieux?loc=75&gad_source=1#carte');
  assert.equal(avecSuivi('/x?utm_source=site', '/y?utm_source=google'), '/x?utm_source=site');
  assert.equal(avecSuivi('https://ailleurs.fr/', '/y?gclid=A'), 'https://ailleurs.fr/');
  assert.equal(avecSuivi('/x', '/y'), '/x');
});

test('avant la bascule : nouveau. sert le site, rien ne change', async () => {
  const { srv, get } = await demarrer('https://nouveau.magnoliatraiteur.fr');
  try {
    const r = await get('nouveau.magnoliatraiteur.fr', '/contact');
    assert.equal(r.code, 200); assert.equal(r.h['x-robots-tag'], undefined);
    const o = await get('nouveau.magnoliatraiteur.fr', '/couscous-party/?gclid=ABC&utm_source=google');
    assert.equal(o.code, 301); assert.equal(o.h.location, '/saveurs-du-monde/couscous-party?gclid=ABC&utm_source=google');
    assert.equal((await get('nouveau.magnoliatraiteur.fr', '/wp-content/uploads/2024/01/a.jpg')).code, 404);
  } finally { srv.close(); }
});

test('après la bascule : nouveau. mène au nom définitif, API et équipe intactes', async () => {
  const { srv, get } = await demarrer('https://www.magnoliatraiteur.fr');
  const N = 'nouveau.magnoliatraiteur.fr', W = 'www.magnoliatraiteur.fr';
  try {
    for (const p of ['/', '/devis/abc?x=1', '/d/Ab3dEf7h', '/b/plateaux-repas', '/saveurs-du-monde/buffet-antillais?gclid=Z&utm_campaign=12', '/espace-client?t=jeton']) {
      const r = await get(N, p);
      assert.equal(r.code, 302, p); assert.equal(r.h.location, 'https://' + W + p); assert.match(r.h['cache-control'], /no-store/);
    }
    /* restent sur place */
    assert.equal((await get(N, '/admin/')).code, 200);
    assert.equal((await get(N, '/sante')).code, 200);
    assert.notEqual((await get(N, '/api/boite/recevoir/mauvaise-cle', { method: 'POST', body: {} })).code, 302);
    assert.equal((await get(N, '/css/site.css')).code, 200);
    /* équipe connectée sur l'ancienne adresse : elle continue à voir ses aperçus */
    const l = await get(N, '/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    assert.equal(l.code, 200, l.t);
    const cookie = [].concat(l.h['set-cookie']).map(c => c.split(';')[0]).join('; ');
    assert.equal((await get(N, '/contact?apercu', { cookie })).code, 200);
    /* nom définitif : servi directement, pas de boucle */
    const w = await get(W, '/contact');
    assert.equal(w.code, 200); assert.equal(w.h['x-robots-tag'], undefined);
    assert.match((await get(W, '/sitemap.xml')).t, /<loc>https:\/\/www\.magnoliatraiteur\.fr\/<\/loc>/);
    assert.equal((await get(W, '/sitemap_index.xml')).h.location, '/sitemap.xml');
    assert.equal((await get('magnolia-traiteur-production.up.railway.app', '/contact')).h['x-robots-tag'], 'noindex');
    /* images de l'ancien WordPress, sans boucle si le fichier n'existe plus */
    assert.equal((await get(W, '/wp-content/uploads/2024/01/a.jpg')).h.location, 'https://magnoliatraiteur.fr/wp-content/uploads/2024/01/a.jpg?ancien=1');
    assert.equal((await get(W, '/wp-content/uploads/2024/01/a.jpg?ancien=1')).code, 404);
  } finally { srv.close(); }
});
