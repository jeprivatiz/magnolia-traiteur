'use strict';
/* « 👤 Attribuer » plusieurs nouvelles opportunités cochées à un commercial (Jean-Luc, 2026-12-25) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const RDA = require('../server/relances-devis-auto');

const J = 864e5, iso = t => new Date(t).toISOString();

test('attribuer plusieurs opportunités d’un coup, sans envoi et sans arrêter les relances automatiques', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push(o); return { test: true }; }, async sendSms(o) { envois.push(o); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store, srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, j: await r.json().catch(() => ({})) };
  };
  const attribuer = body => call('/api/admin/actions/attribuer-demandes', { method: 'POST', body });
  try {
    assert.notEqual((await attribuer({ ids: ['a'], commercial: 'Romain GOUJON' })).status, 200, 'réservé à l’équipe connectée');
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await store.set('_users/u_romain', { email: 'romain@magnolia.test', name: 'Romain GOUJON', portable: '0600000000', role: 'collab' });
    const now = Date.now(), envoi = iso(now - 3 * J), note = iso(now - 2 * J);
    const dem = (id, o = {}) => store.set('demandes/' + id, { id, ref: 'R-' + id, type: 'devis', contact: { nom: 'Client ' + id }, clientId: 'c' + id, statut: 'devis_envoye', devisAuto: { envoye: true }, createdAt: envoi, historique: [], ...o });
    await dem('a'); await dem('b', { statut: 'demande', devisAuto: null });
    await dem('pris', { commercial: 'Stéphanie', priseEnCharge: { at: note, par: 'Stéphanie' } });
    await dem('classee', { classee: true }); await dem('msg', { type: 'contact' });
    /* une note de l'équipe avait été mise quand personne ne suivait le client */
    await store.set('clients/ca', { id: 'ca', nom: 'Client a', email: 'a@exemple.fr', journal: [{ at: note, type: 'note', texte: 'x', par: 'Liam BERNARD' }] });
    await store.set('devis/va', { id: 'va', numero: 'D-1', statut: 'envoye', auto: true, commercial: null, demandeId: 'a', clientId: 'ca', createdAt: envoi, envoyeLe: envoi, envois: [{ at: envoi, ia: true }], evenement: { date: iso(now + 30 * J).slice(0, 10) }, lignes: [] });
    envois.length = 0;

    assert.equal((await attribuer({ ids: [], commercial: 'Romain GOUJON' })).status, 400);
    assert.equal((await attribuer({ ids: ['a'], commercial: '' })).status, 400);
    assert.equal((await attribuer({ ids: ['a'], commercial: 'Inconnu' })).status, 400);
    const r = await attribuer({ ids: ['a', 'b', 'pris', 'classee', 'msg'], commercial: 'romain goujon' });
    assert.equal(r.status, 200); assert.equal(r.j.n, 2); assert.equal(r.j.commercial, 'Romain GOUJON');
    assert.equal(r.j.refus.length, 3); assert.match(r.j.refus[0], /déjà suivie par Stéphanie/);
    for (const id of ['a', 'b']) { const d = await store.get('demandes/' + id); assert.equal(d.commercial, 'Romain GOUJON'); assert.ok(d.priseEnCharge); }
    assert.equal((await store.get('demandes/pris')).commercial, 'Stéphanie');
    const v = await store.get('devis/va'); assert.equal(v.commercial.nom, 'Romain GOUJON'); assert.equal(v.commercial.tel, '0600000000');
    assert.equal(envois.length, 0, 'aucun e-mail ni SMS');

    /* relances automatiques : toujours en marche après l'attribution ; une action du commercial les arrête */
    const d = await store.get('demandes/a'), client = await store.get('clients/ca');
    assert.equal(RDA.examiner(v, { dem: d, client, now }).modele, 'relance-j3');
    assert.match(RDA.examiner(v, { dem: { ...d, attributionLot: undefined }, client, now }).raison, /fiche client/, 'sans la marque, l’ancienne note les arrêtait');
    const plus = { ...client, journal: [...client.journal, { at: iso(now + 6e4), type: 'appel', texte: 'Rappelé', par: 'Romain GOUJON' }] };
    assert.match(RDA.examiner(v, { dem: d, client: plus, now: now + 12e4 }).raison, /fiche client/);
    assert.match(RDA.examiner({ ...v, modifieLe: note }, { dem: d, client, now }).raison, /pas encore renvoyé/);
    /* un onglet resté ouvert ne retire pas la marque */
    const { attributionLot, ...vieux } = d; await call('/api/admin/demandes/a', { method: 'PUT', body: vieux });
    assert.ok((await store.get('demandes/a')).attributionLot);
  } finally { srv.close(); }
});
