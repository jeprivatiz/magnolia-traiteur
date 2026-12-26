'use strict';
/* Bandeau cookies + Google Consent Mode v2 + origine Google Ads des demandes (Jean-Luc, 2026-12-04) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const SRC = require('../server/sources');

test('origine de la visite : Google Ads reconnu, champs nettoyés', () => {
  assert.equal(SRC.canalVisite(SRC.visiteDe({ gclid: 'abc123', entree: '/saveurs-du-monde/antillais' })), 'Google Ads');
  assert.equal(SRC.canalVisite(SRC.visiteDe({ utm_source: 'google', utm_medium: 'cpc' })), 'Google Ads');
  assert.equal(SRC.canalVisite(SRC.visiteDe({ utm_source: 'newsletter', utm_medium: 'email' })), 'Newsletter');
  assert.equal(SRC.canalVisite(SRC.visiteDe({ entree: '/' })), '');
  assert.equal(SRC.visiteDe({ entree: 'http://ailleurs', toto: 1 }), null);
  assert.equal(SRC.visiteDe(null), null);
  /* provenance lisible (Jean-Luc, 2026-12-14) : mêmes noms de portails que la Boîte mail partagée */
  const P = v => SRC.provenance(SRC.visiteDe(v) || {});
  assert.equal(P({ utm_source: '1001salles' }), '1001 salles');
  assert.equal(P({ utm_source: 'abcsalles' }), 'ABC salles');
  assert.equal(P({ utm_source: 'mariages-net' }), 'Mariages.net');
  assert.equal(P({ referent: 'www.1001salles.com' }), '1001 salles');
  assert.equal(P({ referent: 'www.google.fr' }), 'Google (naturel)');
  assert.equal(P({ referent: 'www.google.fr', clic: 'google' }), 'Google Ads');
  assert.equal(P({ referent: 'magnoliatraiteur.fr' }), 'Ancien site Magnolia');
  /* case « Publicité Instagram » des opportunités par source (Jean-Luc, 2026-12-26) : lien donné pour ses publicités, et visite depuis le profil */
  assert.equal(P({ utm_source: 'instagram', utm_medium: 'pub', clic: 'meta' }), 'Instagram (pub)');
  assert.equal(P({ referent: 'l.instagram.com', clic: 'meta' }), 'Instagram');
  assert.equal(P({ entree: '/' }), 'Direct');
  assert.equal(P({ clic: 'pirate' }), 'Direct');
  assert.equal(SRC.provenance(null), '');
  assert.equal(SRC.visiteDe({ utm_campaign: '<b>x</b>' }).utm_campaign, 'bx/b');
});

test('pages : consentement refusé par défaut, liens cookies, page Politique cookies, demande Google Ads', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    const acc = await (await fetch(base + '/')).text();
    assert.match(acc, /gtag\('consent','default',\{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'/);
    assert.ok(acc.indexOf("gtag('consent','default'") < acc.indexOf('/js/site.js'), 'le consentement par défaut est posé avant tout script');
    assert.doesNotMatch(acc, /googletagmanager\.com\/gtag\/js/, 'aucune balise Google chargée par le serveur');
    assert.match(acc, /href="\/cookies">Politique cookies/);
    assert.match(acc, /data-cookies>Gérer mes cookies/);
    const pc = await fetch(base + '/cookies'); assert.equal(pc.status, 200);
    const h = await pc.text(); assert.match(h, /Politique cookies/); assert.match(h, /Modifier mes choix/);

    /* réglage Google Ads → attributs de conversion sur la page */
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const R = (await call('/api/admin/site')).j;
    const R2 = R.reglages || R;
    assert.equal((await call('/api/admin/site', { method: 'PUT', body: { ...R2, suivi: { googleAdsId: 'AW-1234567890', conversionDemande: 'DemLab_01', conversionAppel: 'TelLab_02', conversionSignature: 'SigLab_03' } } })).status, 200);
    const acc2 = await (await fetch(base + '/')).text();
    assert.match(acc2, /data-ads="AW-1234567890"/);
    assert.match(acc2, /data-conv-demande="AW-1234567890\/DemLab_01"/);
    assert.match(acc2, /data-conv-appel="AW-1234567890\/TelLab_02"/);
    assert.match(acc2, /data-conv-signature="AW-1234567890\/SigLab_03"/);

    /* demande venue d'une annonce : origine « Google Ads », visite gardée */
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque');
    const r = await call('/api/demandes', { method: 'POST', body: { nom: 'Lina Pub', email: 'lina@example.test', tel: '06 11 22 33 44', evenement: 'Mariage', date: '2027-06-12', invites: 40, cp: '91140', ville: 'Villebon', lignes: [{ slug: p.slug, qte: Math.max(40, p.min || 1) }], visite: { gclid: 'Cj0KCQ', utm_campaign: 'antillais', entree: '/saveurs-du-monde/antillais' } } });
    assert.equal(r.status, 200);
    const d = (await call('/api/admin/demandes')).j.find(x => x.contact.nom === 'Lina PUB' || /Lina/.test(x.contact.nom));
    assert.equal(d.canal, 'Google Ads');
    assert.equal(d.visite.utm_campaign, 'antillais');
    assert.equal(d.visite.entree, '/saveurs-du-monde/antillais');
    const cl = (await call('/api/admin/clients/' + d.clientId)).j;
    assert.equal((cl.data || cl).canal, 'Google Ads');
    assert.equal(d.provenance, 'Google Ads');
    /* lien marqué d'un portail (Jean-Luc, 2026-12-14) : provenance « 1001 salles » sur la demande, la liste et la fiche client */
    const r2 = await call('/api/demandes', { method: 'POST', body: { nom: 'Paul Portail', email: 'paul@example.test', tel: '06 22 33 44 55', type: 'contact', message: 'Bonjour', lignes: [], visite: { utm_source: '1001salles', entree: '/', le: '2026-12-10' } } });
    assert.equal(r2.status, 200);
    const d2 = (await call('/api/admin/demandes')).j.find(x => /Paul/.test(x.contact.nom));
    assert.equal(d2.provenance, '1001 salles');
    assert.equal(d2.canal, '1001 salles');
    assert.equal(d2.visite.le, '2026-12-10');
    const f2 = (await call('/api/admin/actions/historique-client/' + d2.clientId)).j;
    if (f2?.demandes) assert.equal(f2.demandes[0].provenance, '1001 salles');
    /* visite directe : « Direct », l'origine reste « Site » */
    await call('/api/demandes', { method: 'POST', body: { nom: 'Dora Direct', email: 'dora@example.test', tel: '06 33 44 55 66', type: 'contact', message: 'Bonjour', lignes: [], visite: { entree: '/' } } });
    const d3 = (await call('/api/admin/demandes')).j.find(x => /Dora/.test(x.contact.nom));
    assert.equal(d3.provenance, 'Direct');
    assert.equal(d3.canal, 'Site');
  } finally { srv.close(); }
});
