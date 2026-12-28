'use strict';
/* Commercial changé sur le devis : l'opportunité suit (Inès de Almeida, Jean-Luc, 2026-12-28) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('changer le commercial d’un devis fait suivre l’opportunité', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store, srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const c = r.headers.getSetCookie().find(x => x.startsWith('mg_s=')); if (c) cookie = c.split(';')[0];
    return { status: r.status, j: await r.json().catch(() => ({})) }; }; };
  const chef = session(), romain = session();
  const enregistrer = async (qui, id, commercial, plus = {}) => { const v = (await chef('/api/admin/devis/' + id)).j; return qui('/api/admin/devis/' + id, { method: 'PUT', body: { ...v, commercial: { nom: commercial, tel: '', email: '' }, ...plus } }); };
  const com = async id => (await store.get('demandes/' + id)).commercial || '';
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    assert.equal((await chef('/api/admin/actions/equipe', { method: 'POST', body: { prenom: 'Romain', nomFamille: 'Goujon', email: 'r@magnolia.test', password: 'provisoire-123', droits: {} } })).status, 200);
    await romain('/api/auth/login', { method: 'POST', body: { email: 'r@magnolia.test', password: 'provisoire-123' } });
    const at = new Date(Date.now() - 5 * 864e5).toISOString();
    const dossier = async (id, commercial) => {
      await store.set('demandes/' + id, { id, ref: 'R-' + id, type: 'devis', contact: { nom: 'Client ' + id }, statut: 'relance', createdAt: at, historique: [], ...(commercial ? { commercial, priseEnCharge: { at, par: commercial } } : { devisAuto: { envoye: true } }) });
      await store.set('devis/v' + id, { id: 'v' + id, numero: 'D-' + id, statut: 'envoye', auto: true, commercial: commercial || null, demandeId: id, createdAt: at, envoyeLe: at, evenement: {}, lignes: [] });
    };
    await dossier('ines', 'Liam Bernard'); await dossier('libre', ''); await dossier('collegue', 'Liam Bernard');
    const vues = async () => (await romain('/api/admin/demandes')).j.map(d => d.id).sort();
    assert.deepEqual(await vues(), ['libre']);

    /* simple enregistrement sans toucher à la case : l'opportunité reste chez son commercial */
    let r = await enregistrer(chef, 'vines', 'Romain GOUJON');
    assert.equal(r.status, 200); assert.equal(r.j.opportuniteA, undefined); assert.equal(await com('ines'), 'Liam Bernard');

    /* case changée à la main : l'opportunité passe à Romain, qui la voit */
    r = await enregistrer(chef, 'vines', 'Romain GOUJON', { commercialChoisi: true });
    assert.equal(r.j.opportuniteA, 'Romain GOUJON'); assert.equal(await com('ines'), 'Romain GOUJON');
    assert.equal((await store.get('devis/vines')).commercialChoisi, undefined, 'marque jamais gardée sur le devis');
    assert.equal((await store.get('demandes/ines')).statut, 'relance', 'la timeline ne bouge pas');
    assert.deepEqual(await vues(), ['ines', 'libre']);

    /* opportunité sans commercial : elle est prise en charge, donc passe dans Opportunités en cours */
    r = await enregistrer(chef, 'vlibre', 'Romain GOUJON', { commercialChoisi: true });
    const l = await store.get('demandes/libre'); assert.equal(l.commercial, 'Romain GOUJON'); assert.equal(l.priseEnCharge.par, 'Romain GOUJON');

    /* un commercial ne prend pas le client d'un collègue qu'il ne voit pas, même si le devis est à son nom */
    await store.set('devis/vcollegue', { ...(await store.get('devis/vcollegue')), commercial: { nom: 'Romain GOUJON' } });
    r = await enregistrer(romain, 'vcollegue', 'Romain GOUJON', { commercialChoisi: true });
    assert.equal(r.status, 200); assert.equal(r.j.opportuniteA, undefined); assert.equal(await com('collegue'), 'Liam Bernard');
  } finally { srv.close(); srv.closeAllConnections(); }
});
