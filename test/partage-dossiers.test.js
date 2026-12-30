'use strict';
/* « Voit aussi les dossiers de… » (Jean-Luc, 2026-12-23) : Romain et Taylor voient les clients l'un de l'autre, personne d'autre n'y gagne. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('dossiers partagés entre Romain et Taylor seulement', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const lancer = async () => { const app = await createApp({ env, noTimers: true, log }); const srv = app.listen(0); return { app, srv, base: 'http://127.0.0.1:' + srv.address().port }; };
  let s = await lancer();
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(s.base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.getSetCookie().find(x => x.startsWith('mg_s=')); if (c) cookie = c.split(';')[0]; let j = null; try { j = await r.json(); } catch { /* */ } return { status: r.status, j }; }; };
  const chef = session(), romain = session(), taylor = session(), steph = session(), visiteur = session();
  const noms = async qui => (await qui('/api/admin/demandes')).j.map(x => x.contact.nom).sort();
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    for (const [prenom, nomFamille] of [['Romain', 'Goujon'], ['Taylor', 'Mokekola'], ['Stéphanie', 'De Campos']])
      assert.equal((await chef('/api/admin/actions/equipe', { method: 'POST', body: { prenom, nomFamille, email: prenom[0].toLowerCase() + '@magnolia.test', password: 'provisoire-123', droits: {} } })).status, 200);
    const p = (await s.app.locals.catalogue.get()).produits.find(x => x.prixCents > 0 && x.statut !== 'masque');
    for (const nom of ['Anne Un', 'Bruno Deux', 'Carla Trois', 'Denis Libre'])
      assert.equal((await visiteur('/api/demandes', { method: 'POST', body: { nom, email: nom.split(' ')[0].toLowerCase() + '@example.test', tel: '06 12 34 56 78', evenement: 'Anniversaire', date: '2027-06-12', invites: 40, cp: '91140', ville: 'Villebon-sur-Yvette', lignes: [{ slug: p.slug, qte: Math.max(40, p.min || 1) }] } })).status, 200);
    const dem = (await chef('/api/admin/demandes')).j, d = n => dem.find(x => x.contact.nom.startsWith(n));
    for (const [n, commercial] of [['Anne', 'Romain GOUJON'], ['Bruno', 'Taylor MOKEKOLA'], ['Carla', 'Stéphanie DE CAMPOS']])
      assert.equal((await chef('/api/admin/demandes/' + d(n).id, { method: 'PUT', body: { ...d(n), commercial } })).status, 200);
    for (const [qui, email] of [[romain, 'r'], [taylor, 't'], [steph, 's']]) await qui('/api/auth/login', { method: 'POST', body: { email: email + '@magnolia.test', password: 'provisoire-123' } });
    assert.deepEqual(await noms(romain), ['Anne UN', 'Denis LIBRE'], 'avant : seulement les siens');

    /* reprise du 2026-12-30 (Romain ne voit que les siens) déjà passée : elle a son test, voir-opportunites.test.js */
    await s.app.locals.store.set('_migr/voirOpps1', { at: 'x' });
    /* redémarrage : la reprise unique met le partage en place, dans les deux sens */
    await new Promise(r => { s.srv.close(r); s.srv.closeAllConnections(); });
    await s.app.locals.store.flush();
    s = await lancer();
    assert.deepEqual(await noms(romain), ['Anne UN', 'Bruno DEUX', 'Denis LIBRE']);
    assert.deepEqual(await noms(taylor), ['Anne UN', 'Bruno DEUX', 'Denis LIBRE']);
    assert.deepEqual(await noms(steph), ['Carla TROIS', 'Denis LIBRE'], 'Stéphanie ne gagne rien');
    assert.equal((await romain('/api/admin/demandes/' + d('Bruno').id)).status, 200);
    assert.equal((await romain('/api/admin/demandes/' + d('Carla').id)).status, 404, 'les dossiers des autres restent cachés');
    const sR = (await romain('/api/session')).j;
    assert.deepEqual(sR.partage, ['Taylor MOKEKOLA']); assert.equal(sR.droits.toutes, false); assert.equal(sR.droits.factures, false, 'aucun autre droit');
    assert.equal((await steph('/api/session')).j.partage, undefined);
    assert.deepEqual((await romain('/api/admin/stats')).j.commerciaux, ['Romain GOUJON', 'Taylor MOKEKOLA']);
    assert.equal((await romain('/api/admin/stats?com=' + encodeURIComponent('Stéphanie DE CAMPOS'))).j.nouvelles, 0, 'filtrer sur un autre ne montre rien');

    /* réglage dans Équipe & activité : réservé à l'administrateur, et décochable (la reprise ne le remet pas) */
    const eq = (await chef('/api/admin/actions/equipe')).j, u = m => eq.find(x => x.email === m + '@magnolia.test');
    assert.deepEqual(u('r').partage, [u('t').id]); assert.deepEqual(u('t').partage, [u('r').id]);
    assert.equal((await steph('/api/admin/actions/equipe/' + u('s').id, { method: 'PATCH', body: { partage: [u('r').id] } })).status, 403);
    assert.equal((await chef('/api/admin/actions/equipe/' + u('r').id, { method: 'PATCH', body: { partage: [] } })).status, 200);
    await new Promise(r => { s.srv.close(r); s.srv.closeAllConnections(); });
    await s.app.locals.store.flush();
    s = await lancer();
    assert.deepEqual(await noms(romain), ['Anne UN', 'Denis LIBRE']);
    assert.deepEqual(await noms(taylor), ['Anne UN', 'Bruno DEUX', 'Denis LIBRE']);
  } finally { s.srv.close(); s.srv.closeAllConnections(); }
});
