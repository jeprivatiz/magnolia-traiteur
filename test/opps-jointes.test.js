'use strict';
/* même client + même date d'événement = une seule opportunité (Jean-Luc, 2026-12-24) : server/opps-jointes.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const OJ = require('../server/opps-jointes');

const MIN = 6e4, iso = t => new Date(t).toISOString();
async function appli() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-oj-')), mails = [], sms = [];
  const brevo = { live: false, async sendEmail(o) { mails.push(o); return { test: true }; }, async sendSms(o) { sms.push(o); return { test: true }; } };
  const app = await require('../server/index').createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store, now = Date.now();
  await store.set('_migr/oppsJointes', { at: iso(now - 600 * MIN) });
  const dem = (id, o = {}, il = 30) => store.set('demandes/' + id, { id, ref: 'R-' + id, type: 'devis', statut: 'devis_envoye', contact: { nom: 'Marie DUPONT', email: 'marie@exemple.fr', tel: '06 12 34 56 78' }, evenement: { type: 'Mariage', date: '2027-06-12' }, canal: 'ABC salles', createdAt: iso(now - il * MIN), historique: [], ...o });
  const dv = (id, demandeId, o = {}) => store.set('devis/' + id, { id, numero: 'D-' + id, demandeId, statut: 'envoye', lignes: [], createdAt: iso(now), ...o });
  return { app, store, mails, sms, now, dem, dv, tour: (t = now) => app.locals.oppsJointes.tour(t) };
}

test('même client : e-mail, sinon téléphone ; la date doit être la même', () => {
  const d = (id, email, tel, date = '2027-06-12') => ({ id, contact: { email, tel }, evenement: { date } });
  assert.equal(OJ.memeDossier(d('1', 'A@x.fr', ''), d('2', 'a@x.fr ', '')), true);
  assert.equal(OJ.memeDossier(d('1', 'a@x.fr', '0612345678'), d('2', 'b@x.fr', '0612345678')), false, 'deux e-mails différents');
  assert.equal(OJ.memeDossier(d('1', '', '+33 6 12 34 56 78'), d('2', 'b@x.fr', '06.12.34.56.78')), true);
  assert.equal(OJ.memeDossier(d('1', 'a@x.fr', ''), d('2', 'a@x.fr', '', '2027-06-13')), false);
  assert.equal(OJ.memeDossier(d('1', 'a@x.fr', '', ''), d('2', 'a@x.fr', '', '')), false, 'sans date');
});

test('une nouvelle demande rejoint l’opportunité ouverte, avec ses devis, sans rien envoyer au client ; « Séparer » remet tout', async () => {
  const { app, store, mails, sms, dem, dv, tour } = await appli();
  await dem('a', { statut: 'relance', commercial: 'Romain GOUJON', priseEnCharge: { par: 'Romain GOUJON' } }, 90);
  await dem('b', { canal: '1001 salles', message: 'Une autre salle ?' });
  await dem('c', { evenement: { type: 'Mariage', date: '2027-07-01' } });
  await dv('1', 'a'); await dv('2', 'b'); await dv('3', 'c');
  const avantB = await store.get('demandes/b');
  await store.set('tickets/t', { id: 't', demandeId: 'b', messages: [] });
  assert.equal((await tour()).length, 1);
  const a = await store.get('demandes/a');
  assert.equal(a.statut, 'relance'); assert.equal(a.commercial, 'Romain GOUJON');
  assert.deepEqual(a.jointes.map(j => [j.ref, j.canal, j.message, j.devis]), [['R-b', '1001 salles', 'Une autre salle ?', ['D-2']]]);
  assert.equal(await store.get('demandes/b'), null);
  assert.equal((await store.get('devis/2')).demandeId, 'a');
  assert.equal((await store.get('tickets/t')).demandeId, 'a');
  assert.equal((await store.get('devis/3')).demandeId, 'c', 'autre date : à part');
  assert.equal(mails.filter(m => /marie@/.test(m.to)).length + sms.length, 0);
  assert.equal((await tour()).length, 0);
  assert.equal((await app.locals.oppsJointes.principalDe('b')).id, 'a');
  /* demandes reçues par source : les deux comptent, chacune dans la sienne */
  const S = require('../server/sources').parSource({ demandes: (await store.list('demandes')).map(x => x.data), devis: (await store.list('devis')).map(x => x.data) });
  assert.deepEqual(S.lignes.map(l => [l.source, l.demandes, l.envoyes]).sort(), [['1001 salles', 1, 1], ['ABC salles', 2, 2]]);
  assert.equal((await app.locals.oppsJointes.separer('b')).ok, true);
  const { separee, ...b } = await store.get('demandes/b');
  assert.deepEqual(b, avantB); assert.ok(separee);
  assert.equal((await store.get('devis/2')).demandeId, 'b'); assert.equal((await store.get('devis/2')).demandeOrigine, undefined);
  assert.equal((await store.get('demandes/a')).jointes, undefined);
  assert.equal((await tour()).length, 0, 'séparée à la main : ne se regroupe plus toute seule');
});

test('jamais tout seul : signée, refusée, archivée, déjà traitée, deux commerciaux, devis IA en cours, plateaux, demandes d’avant', async () => {
  for (const [a, b] of [[{ statut: 'accord' }], [{ statut: 'reserve' }], [{ statut: 'refuse' }], [{ archive: { at: 'x' } }], [{ classee: true }], [{ commercial: 'Taylor' }, { commercial: 'Romain' }],
    [{}, { devisAuto: { enCours: true } }], [{}, { commandePlateaux: {} }], [{}, { type: 'contact' }], [{}, { createdAt: '2026-01-02T00:00:00.000Z' }]]) {
    const { store, dem, tour } = await appli();
    await dem('a', a, 90); await dem('b', b || {});
    if (b?.createdAt) await dem('a', { createdAt: '2026-01-01T00:00:00.000Z' });
    assert.equal((await tour()).length, 0, JSON.stringify([a, b]));
    assert.ok(await store.get('demandes/b'));
  }
});

test('commercial et étape : le nom de la seconde demande est gardé si la première n’en avait pas', async () => {
  const { app, store, dem, dv, tour } = await appli();
  await dem('a', { statut: 'demande' }, 90); await dem('b', { commercial: 'Taylor MOKEKOLA', priseEnCharge: { par: 'Taylor MOKEKOLA' }, statut: 'discussion' }); await dv('2', 'b');
  /* celle qui est suivie par un commercial est gardée seulement si elle est la plus ancienne : la nouvelle rejoint toujours l'ancienne */
  assert.equal((await tour()).length, 1);
  let a = await store.get('demandes/a');
  assert.equal(a.commercial, 'Taylor MOKEKOLA'); assert.equal(a.statut, 'discussion'); assert.ok(a.priseEnCharge);
  await app.locals.oppsJointes.separer('b');
  a = await store.get('demandes/a');
  assert.equal(a.commercial, ''); assert.equal(a.statut, 'demande'); assert.equal(a.priseEnCharge, undefined);
});

test('écran : doublons existants, regrouper, ancien lien, onglet resté ouvert, séparer', async () => {
  const { app, store, dem, dv } = await appli();
  const srv = app.listen(0), u0 = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, method = 'GET', body) => { const r = await fetch(u0 + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json() }; };
  try {
    await call('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    await dem('a', {}, 90); await dem('b', { classee: true }); await dem('r', { statut: 'refuse' }); await dv('1', 'a'); await dv('2', 'b');
    const g = (await call('/api/admin/opps-jointes/doublons')).j;
    assert.equal(g.length, 1); assert.equal(g[0].principal.id, 'a'); assert.deepEqual(g[0].autres.map(x => x.id), ['b']);
    const vieux = (await call('/api/admin/demandes/b')).j, vieuxDevis = (await call('/api/admin/devis/2')).j;
    assert.equal((await call('/api/admin/opps-jointes/regrouper', 'POST', { principal: 'a', autres: ['b'] })).j.n, 1);
    assert.equal((await call('/api/admin/demandes/b')).j.id, 'a', 'ancien lien');
    assert.equal((await call('/api/admin/demandes/b', 'PUT', vieux)).status, 409);
    assert.equal((await call('/api/admin/devis/2', 'PUT', { ...vieuxDevis, titre: 'Corrigé' })).status, 200);
    assert.equal((await store.get('devis/2')).demandeId, 'a', 'un onglet resté ouvert ne détache pas le devis');
    const L = (await call('/api/admin/demandes')).j, a = L.find(x => x.id === 'a');
    assert.equal(a.jointes.length, 1); assert.deepEqual(a.memeDate.map(x => [x.ref, x.statut]), [['R-r', 'refuse']]);
    await call('/api/admin/demandes/a', 'PUT', { ...a, jointes: [], notes: 'ok' });
    assert.equal((await store.get('demandes/a')).jointes.length, 1); assert.equal((await store.get('demandes/a')).memeDate, undefined);
    assert.equal((await call('/api/admin/opps-jointes/separer/b', 'POST', {})).status, 200);
    assert.equal((await store.get('devis/2')).demandeId, 'b');
    assert.equal((await store.get('demandes/b')).classee, true);
  } finally { srv.close(); }
});

test('reprise des doublons acceptés : une seule fois, jamais deux commerciaux ni un client hors liste', async () => {
  const { app, store, mails, sms, dem, dv } = await appli(), cl = n => ({ contact: { nom: n, email: n + '@x.fr' } });
  await dem('a', { ...cl('un'), createdAt: '2026-01-01T00:00:00.000Z' }); await dem('b', { ...cl('un'), classee: true, createdAt: '2026-01-02T00:00:00.000Z' }); await dv('2', 'b');
  await dem('c', { ...cl('deux'), commercial: 'Taylor' }); await dem('d', { ...cl('deux'), commercial: 'Romain' });
  await dem('e', cl('trois')); await dem('f', cl('trois'));
  const r = await app.locals.oppsJointes.reprise(['R-a', 'R-b', 'R-c', 'R-d']);
  assert.deepEqual(r.faits, ['R-b → R-a']); assert.equal(r.laisses.length, 1);
  assert.equal((await store.get('devis/2')).demandeId, 'a'); assert.ok(await store.get('demandes/d')); assert.ok(await store.get('demandes/f'));
  assert.equal(await app.locals.oppsJointes.reprise(['R-e', 'R-f']), null);
  assert.equal(mails.length + sms.length, 0);
  assert.equal((await app.locals.oppsJointes.separer('b')).ok, true); assert.equal((await store.get('demandes/b')).classee, true);
});

test('client suivi par deux commerciaux : regroupé chez celui que Jean-Luc a choisi, une seule fois', async () => {
  const { app, store, mails, sms, dem, dv } = await appli(), J = app.locals.oppsJointes;
  await dem('t', { commercial: 'Taylor', statut: 'discussion' }, 90); await dem('r', { commercial: 'Romain' }); await dv('1', 't', { commercial: 'Taylor' }); await dv('2', 'r');
  await dem('x', { contact: { email: 'x@x.fr' }, commercial: 'Liam' }); await dem('y', { contact: { email: 'x@x.fr' }, commercial: 'Taylor' });
  const r = await J.reprisePartagee([{ garde: 'R-r', autres: ['R-t'] }, { garde: 'R-x', autres: ['R-y'] }], 'Romain');
  assert.deepEqual(r.faits, ['R-t → R-r']); assert.equal(r.laisses.length, 1); assert.deepEqual(r.avant, [{ devis: 'D-1', commercial: 'Taylor' }, { devis: 'D-2', commercial: '' }]);
  const p = await store.get('demandes/r'); assert.equal(p.commercial, 'Romain'); assert.equal(p.statut, 'discussion');
  const v = await store.get('devis/1'); assert.equal(v.demandeId, 'r'); assert.equal(v.commercial, 'Romain');
  assert.ok(await store.get('demandes/y'));
  assert.equal(await J.reprisePartagee([{ garde: 'R-x', autres: ['R-y'] }], 'Liam'), null);
  assert.equal(mails.length + sms.length, 0);
});
