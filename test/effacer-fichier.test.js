'use strict';
/* Effacer les contacts d'un fichier Excel ; devis signé ou facture → gardé et plus aucun envoi (Jean-Luc, 2026-12-27). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { ecrireXlsx } = require('../server/tableur');
const EFF = require('../server/effacer-fichier');
const { FileStore } = require('../server/store');

const vide = { clients: [], demandes: [], devis: [], factures: [], facturesTl: [], affaires: [], avisTl: [], rdv: [] };

test('classement : libre, signé, en cours, absent, nom seul', () => {
  const clients = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(x => ({ id: x, nom: 'Test ' + x.toUpperCase(), email: x + '@ex.fr' })).concat({ id: 'z1', nom: 'SALIMA' }, { id: 'z2', nom: 'Salima DURAND' });
  const R = EFF.classer([...'abcdefgh'].map(x => ({ email: x + '@ex.fr', nom: '' })).concat({ email: 'x@ex.fr', nom: 'X' }, { email: '', nom: 'SALIMA' }), { ...vide, clients,
    devis: [{ id: 'v1', clientId: 'b', statut: 'accepte' }, { id: 'v2', clientId: 'c', statut: 'envoye' }, { id: 'v3', clientId: 'autre', demandeId: 'd3', statut: 'accepte' }],
    demandes: [{ id: 'd3', contact: { email: 'H@ex.fr' }, statut: 'nouveau' }], factures: [{ id: 'f1', clientId: 'd' }], affaires: [{ id: 'a1', clientId: 'e', statut: 'gagnee' }, { id: 'a2', clientId: 'g', statut: 'perdue' }], avisTl: [{ id: 't', email: 'F@ex.fr' }] });
  assert.deepEqual(R.libres.map(x => x.id), ['a']);
  assert.deepEqual(R.signes.map(x => x.id), ['b', 'd', 'e', 'f', 'h']);
  assert.deepEqual(R.encours.map(x => x.id), ['c', 'g']);
  assert.deepEqual(R.absents.map(x => x.email), ['x@ex.fr']);
  assert.deepEqual(R.sansEmail[0].fiches.map(x => x.id), ['z1'], 'jamais une Salima avec un autre nom');
});

test('blocage : e-mail, copie et SMS refusés, équipe et autres clients servis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-blo-')), store = new FileStore(path.join(dir, 'db.json'));
  await store.init?.();
  const partis = [], brevo = EFF.creerBlocage({ store, log: {}, brevo: { sendEmail: async a => { partis.push(a); return {}; }, sendSms: async a => { partis.push(a); return {}; } } });
  await store.set('clients/c1', { nom: 'Bloqué', email: 'Stop@ex.fr', tel: '06 11 22 33 44' });
  await EFF.creer({ store, rid: () => 'x' }).marquer('c1', 'Test');
  assert.equal((await brevo.sendEmail({ to: ' STOP@ex.fr' })).bloque, true);
  assert.equal((await brevo.sendSms({ to: '+33611223344' })).bloque, true);
  assert.equal(partis.length, 0);
  await brevo.sendEmail({ to: 'ok@ex.fr', cc: ['stop@ex.fr', 'b@ex.fr'] }); assert.deepEqual(partis[0].cc, ['b@ex.fr']);
  await brevo.sendEmail({ to: 'stop@ex.fr', equipe: true }); assert.equal(partis.length, 2);
  await brevo.sendSms({ to: '0699887766' }); assert.equal(partis.length, 3);
});

test('du fichier Excel à l’effacement, fiche corrigée, remise et destruction de la copie', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-efff-')), partis = [];
  const { createApp } = require('../server/index');
  const brevo = { live: true, sendEmail: async a => { partis.push(a); return {}; }, sendSms: async a => { partis.push(a); return {}; }, compte: async () => ({}), expediteurs: async () => ({}) };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body, form } = {}) => { const r = await fetch(base + u, { method, headers: { ...(form ? {} : { 'content-type': 'application/json' }), 'x-mg': '1', cookie }, body: form || (body ? JSON.stringify(body) : undefined) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const id = {}; for (const [k, tel] of [['libre', ''], ['signe', '0611223344'], ['cours', ''], ['garde', '']]) id[k] = (await call('/api/admin/clients', { method: 'POST', body: { nom: 'Essai ' + k, email: k + '@ex.fr', tel } })).j.id;
    for (const k of ['signe', 'cours']) { const v = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: id[k] } })).j; const did = v.id || v.devis?.id; if (k === 'signe') { const d = (await call('/api/admin/devis/' + did)).j; const p = await call('/api/admin/devis/' + did, { method: 'PUT', body: { ...d, statut: 'accepte' } }); assert.equal(p.status, 200, JSON.stringify(p.j)); assert.equal((await call('/api/admin/devis/' + did)).j.statut, 'accepte'); } }
    const fd = new FormData();
    fd.append('fichier', new Blob([ecrireXlsx([{ nom: 'Liste', lignes: [['Adresse e-mail', 'Nom de famille', 'Prénom'], ['LIBRE@ex.fr', '-', 'x'], ['signe@ex.fr', 'S', ''], ['cours@ex.fr', 'C', ''], ['absent@ex.fr', 'A', '']] }])]), 'liste.xlsx');
    const a = await call('/api/admin/actions/effacer-fichier', { method: 'POST', form: fd });
    assert.equal(a.status, 200, JSON.stringify(a.j));
    assert.deepEqual([a.j.libres.length, a.j.signes.length, a.j.encours.length, a.j.absents.length], [1, 1, 1, 1]);
    const r = await call('/api/admin/actions/effacer-fichier/executer', { method: 'POST', body: { tok: a.j.tok } });
    assert.deepEqual([r.j.effaces, r.j.marques, r.j.laisses], [1, 1, 1], JSON.stringify(r.j));
    assert.equal((await call('/api/admin/actions/effacer-fichier/executer', { method: 'POST', body: { tok: a.j.tok } })).status, 410, 'un seul passage');
    assert.equal((await call('/api/admin/clients/' + id.libre)).status, 404);
    assert.equal((await call('/api/admin/clients/' + id.garde)).status, 200, 'un contact hors liste n’est jamais touché');
    let c = (await call('/api/admin/clients/' + id.signe)).j;
    assert.ok(c.aucunEnvoi && c.nePasContacter && c.desinscrit.email && c.desinscrit.sms);
    /* un envoi cliqué par un commercial est refusé aussi, même après un changement d'adresse */
    await call('/api/admin/clients/' + id.signe, { method: 'PUT', body: { ...c, email: 'nouvelle@ex.fr' } });
    partis.length = 0;
    assert.notEqual((await call('/api/admin/actions/anniversaire/' + id.signe, { method: 'POST', body: { canal: 'email', texte: 'Bon anniversaire' } })).status, 200);
    assert.equal(partis.length, 0);
    /* décocher « Ne pas contacter » débloque */
    c = (await call('/api/admin/clients/' + id.signe)).j; assert.ok(c.aucunEnvoi);
    await call('/api/admin/clients/' + id.signe, { method: 'PUT', body: { ...c, nePasContacter: false } });
    assert.equal((await call('/api/admin/clients/' + id.signe)).j.aucunEnvoi, undefined);
    assert.equal((await call(`/api/admin/actions/effacer-clients/${r.j.lot}/remettre`, { method: 'POST' })).j.remis, 1);
    assert.equal((await call('/api/admin/clients/' + id.libre)).status, 200);
  } finally { srv.close(); }
});

test('copie de secours détruite après 7 jours', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-pur-')), store = new FileStore(path.join(dir, 'db.json'));
  await store.init?.();
  await store.set('clients/c1', { nom: 'A', email: 'a@ex.fr' });
  const E = EFF.creer({ store, rid: () => 'abcde', log: {} }), liste = [{ email: 'a@ex.fr', nom: '' }];
  const r = await E.executer({ liste, R: { libres: [{ id: 'c1' }] }, fichier: 'f' }, {}, 'Test');
  assert.equal(r.effaces, 1);
  assert.equal(await E.purger(), 0);
  assert.equal(await E.purger(Date.now() + 8 * 864e5), 1);
  assert.equal((await store.list('_effacements/' + r.lot)).length, 0);
  assert.equal((await store.get('_effacements/' + r.lot)).statut, 'détruit');
});
