'use strict';
/* Jean-Luc, 2027-01-02 : devis refusé en ligne par le client → opportunité archivée aussitôt, personne n'a à le rappeler (server/archive-refus.js) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('refus du client : archivée, sauf si un autre devis est signé ou en attente ; réactivation ; reprise unique', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, S = app.locals.store;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; };
  const at = '2027-01-01T10:00:00.000Z';
  const dem = (id, plus = {}) => S.set('demandes/' + id, { id, ref: 'R-' + id, type: 'devis', contact: { nom: 'Client ' + id }, statut: 'devis_envoye', evenement: { date: '2027-09-11' }, createdAt: at, devisAuto: { envoye: true }, historique: [{ at, statut: 'devis_envoye', par: 'IA' }], ...plus });
  const sha = x => require('crypto').createHash('sha256').update(String(x)).digest('hex');
  const dev = async (id, demandeId, statut = 'envoye', plus = {}) => { await S.set('_devistoken/' + sha('jeton-' + id + '-0123456789abcdef'), { id }); await S.set('devis/' + id, { id, numero: 'D-' + id, token: 'jeton-' + id + '-0123456789abcdef', demandeId, statut, auto: true, clientNom: 'X', lignes: [], evenement: {}, createdAt: at, envoyeLe: at, ...plus }); };
  const refuser = id => call('/api/devis/jeton-' + id + '-0123456789abcdef/refuser', { method: 'POST', body: { motif: 'Trop cher' } });
  const lire = id => S.get('demandes/' + id);
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await call('/api/admin/site', { method: 'PUT', body: { alertes: { emails: 'jl@example.test', sms: '0600000000' } } });

    /* un seul devis, encore dans Nouvelles opportunités */
    await dem('a'); await dev('va', 'a'); envois.length = 0;
    assert.equal((await refuser('va')).status, 200);
    let a = await lire('a');
    assert.equal(a.statut, 'refuse'); assert.equal(a.motifRefus, 'Trop cher'); assert.equal(a.archive.auto, 'refus'); assert.equal(a.classee, true); assert.ok(!a.priseEnCharge);
    const mail = envois.find(e => e.k === 'email'), sms = envois.find(e => e.k === 'sms');
    assert.match(mail.html, /Inutile de le rappeler/); assert.doesNotMatch(mail.html, /il faut appeler/);
    assert.match(sms.content, /opportunité archivée/); assert.doesNotMatch(sms.content, /à appeler/);

    /* déjà suivie par un commercial : archivée aussi, sans « classee » */
    await dem('b', { commercial: 'Liam Bernard', priseEnCharge: { at } }); await dev('vb', 'b');
    await refuser('vb'); assert.equal((await lire('b')).archive.auto, 'refus'); assert.ok(!(await lire('b')).classee);

    /* deux devis : le premier refus laisse l'opportunité ouverte, le second l'archive */
    await dem('c'); await dev('vc1', 'c'); await dev('vc2', 'c'); envois.length = 0;
    await refuser('vc1'); let c = await lire('c');
    assert.equal(c.statut, 'devis_envoye'); assert.ok(!c.archive && !c.classee);
    assert.match(envois.find(e => e.k === 'email').html, /reste ouverte/);
    await refuser('vc2'); c = await lire('c');
    assert.equal(c.statut, 'refuse'); assert.equal(c.archive.auto, 'refus');
    /* autre devis signé : ouverte ; autre devis expiré : n'attend plus rien */
    await dem('d', { statut: 'reserve' }); await dev('vd1', 'd', 'accepte'); await dev('vd2', 'd'); await refuser('vd2');
    assert.equal((await lire('d')).statut, 'reserve');
    await dem('e'); await dev('ve1', 'e', 'envoye', { validiteJusquau: '2026-01-01' }); await dev('ve2', 'e'); await refuser('ve2');
    assert.equal((await lire('e')).archive.auto, 'refus');

    /* « Sans réponse » n'est pas un refus du client : pas archivée ; s'il refuse ensuite lui-même, elle l'est */
    const sr = { statut: 'refuse', motifRefus: 'Sans réponse après 3 relances', historique: [{ at, statut: 'refuse', par: 'IA (relance automatique)' }] };
    await dem('f', sr); await dem('g', sr); await dev('vg', 'g'); await refuser('vg');
    const g = await lire('g'); assert.equal(g.archive.auto, 'refus'); assert.equal(g.motifRefus, 'Trop cher'); assert.equal(g.motifRefusClient, true);

    /* reprise des anciens refus : une seule fois, rien envoyé */
    const vieux = { statut: 'refuse', motifRefus: 'Trop cher', motifRefusClient: true, historique: [{ at, statut: 'refuse', par: 'client (en ligne)' }] };
    await dem('h', vieux); await dem('i', vieux); await dev('vi', 'i'); envois.length = 0;
    assert.deepEqual(await app.locals.archiverRefusClients(), ['R-h']);
    assert.ok(!(await lire('f')).archive, 'sans réponse : pas touchée'); assert.ok(!(await lire('i')).archive, 'un devis attend encore');
    await dem('j', vieux); assert.deepEqual(await app.locals.archiverRefusClients(), []); assert.equal(envois.length, 0);

    /* réactivée : sort des archives ; désarchivée à la main : revient */
    a = await lire('a');
    await call('/api/admin/demandes/a', { method: 'PUT', body: { ...a, statut: 'devis_envoye', motifRefus: '' } });
    a = await lire('a'); assert.ok(!a.archive && !a.classee); assert.ok(a.priseEnCharge);
    await call('/api/admin/demandes/b', { method: 'PUT', body: { ...(await lire('b')), notes: 'x' } });
    assert.ok((await lire('b')).archive, 'une simple note ne la sort pas');
    await call('/api/admin/actions/discussion/b', { method: 'POST', body: { texte: 'Il revient vers nous' } });
    assert.ok(!(await lire('b')).archive);
    await call('/api/admin/actions/archiver-demandes', { method: 'POST', body: { ids: ['h'], archive: false } });
    const h = await lire('h'); assert.ok(!h.archive && !h.archiveDateNon);
  } finally { srv.close(); }
});
