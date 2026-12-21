'use strict';
/* Archivage automatique des opportunités à date passée (Jean-Luc, 2026-12-21) : server/archive-dates.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AD = require('../server/archive-dates');

test('règle : ouvertes seulement, le lendemain de l’événement ; avertissement sur 7 jours', () => {
  const auj = '2026-12-21';
  const d = (statut, date, plus = {}) => ({ id: statut + date, statut, evenement: { date }, ...plus });
  assert.equal(AD.aArchiver(d('discussion', '2026-12-20'), auj), true);
  assert.equal(AD.aArchiver(d('demande', '2026-12-21'), auj), false, 'le jour même : pas encore');
  assert.equal(AD.aArchiver(d('accord', '2026-12-20'), auj), true, 'Accord (attente d’acompte) archivé aussi');
  for (const st of ['reserve', 'termine', 'refuse']) assert.equal(AD.aArchiver(d(st, '2026-01-01'), auj), false, st + ' jamais touchée');
  assert.equal(AD.aArchiver(d('relance', '2026-12-01', { archiveDateNon: true }), auj), false, 'désarchivée à la main');
  assert.equal(AD.aArchiver(d('relance', '2026-12-01', { type: 'contact' }), auj), false);
  assert.equal(AD.aArchiver(d('relance', ''), auj), false, 'sans date');
  const B = AD.bientot([d('demande', '2026-12-21'), d('devis_envoye', '2026-12-24'), d('relance', '2026-12-27'), d('relance', '2026-12-28'), d('reserve', '2026-12-22')], auj);
  assert.deepEqual(B.map(x => [x.date, x.jours]), [['2026-12-21', 1], ['2026-12-24', 4], ['2026-12-27', 7]]);
});

test('passage automatique + désarchiver = plus jamais archivée toute seule', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const S = app.locals.store, now = Date.parse('2026-12-21T08:00:00Z'), at = new Date(now - 30 * 864e5).toISOString();
    const mk = (id, statut, date, plus = {}) => S.set('demandes/' + id, { id, ref: 'D-' + id, type: 'devis', contact: { nom: 'Client ' + id }, statut, evenement: { date }, createdAt: at, ...plus });
    await mk('nouv', 'demande', '2026-12-19');
    await mk('enc', 'discussion', '2026-12-20', { priseEnCharge: { at } });
    await mk('sig', 'reserve', '2026-12-10', { priseEnCharge: { at } });
    await mk('fut', 'relance', '2026-12-23', { priseEnCharge: { at } });
    const faits = await app.locals.archiverDatesPassees(now);
    assert.deepEqual(faits.map(f => f.id).sort(), ['enc', 'nouv']);
    const nouv = await S.get('demandes/nouv'), enc = await S.get('demandes/enc');
    assert.equal(nouv.archive.auto, 'date'); assert.equal(nouv.classee, true, 'retirée des Nouvelles opportunités');
    assert.equal(enc.archive.auto, 'date'); assert.ok(!enc.classee);
    assert.ok(!(await S.get('demandes/sig')).archive, 'signée jamais touchée');
    assert.ok(!(await S.get('demandes/fut')).archive, 'événement à venir');
    assert.equal((await app.locals.archiverDatesPassees(now)).length, 0, 'un seul passage');
    // désarchiver à la main : revient dans Nouvelles opportunités et ne repart plus toute seule
    assert.equal((await call('/api/admin/actions/archiver-demandes', { method: 'POST', body: { ids: ['nouv'], archive: false } })).j.n, 1);
    const n2 = await S.get('demandes/nouv');
    assert.ok(!n2.archive && !n2.classee && n2.archiveDateNon);
    // un enregistrement ordinaire garde le « ne plus archiver »
    await call('/api/admin/demandes/nouv', { method: 'PUT', body: { ...n2, archiveDateNon: undefined, notes: 'x' } });
    assert.ok((await S.get('demandes/nouv')).archiveDateNon);
    assert.equal((await app.locals.archiverDatesPassees(now)).length, 0);
  } finally { srv.close(); }
});
