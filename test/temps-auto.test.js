'use strict';
/* Temps passé sur le site ajouté tout seul au Suivi du temps, pour le seul compte du responsable (2027-01-01). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AU = require('../server/temps-auto');
const { FAMILLES } = require('../server/temps-types');
const t = h => Date.parse(`2027-01-05T${h}:00+01:00`);
const DOC = { uid: 'u1', jour: '2027-01-05', plages: [[t('09:00'), t('09:59')], [t('14:00'), t('14:29')]], segs: [[t('09:00'), t('09:40'), 'devis'], [t('09:40'), t('09:59'), 'agenda'], [t('14:00'), t('14:29'), 'devis']] };
const somme = L => L.reduce((s, x) => s + x.minutes, 0);

test('une fiche par type de travail, même total que le Journal', () => {
  const L = AU.journee({ uid: 'u1', nom: 'X', jour: '2027-01-05', doc: DOC }), d = L.find(x => x.taches[0] === 'Création et envoi de devis');
  assert.equal(somme(L), 90); assert.equal(d.minutes, 70); assert.deepEqual(d.plages, [{ debut: '09:00', fin: '09:40' }, { debut: '14:00', fin: '14:30' }]); assert.equal(d.depuis, 'auto');
  assert.equal(somme(AU.journee({ jour: '2027-01-05', doc: { plages: DOC.plages } })), 90, 'sans rubrique : compté quand même'); assert.deepEqual(AU.journee({ jour: '2027-01-05', doc: null }), []);
  for (const [nom, famille] of AU.TYPES.slice(0, -1)) assert.ok(FAMILLES.find(f => f.nom === famille)?.types.some(x => x.nom === nom), nom);
});

test('ce qui est noté à la main passe avant : rien compté deux fois', () => {
  const pris = [[570, 600], [840, 850]], L = AU.journee({ jour: '2027-01-05', doc: DOC, pris }); /* 9 h 30 à 10 h, 14 h à 14 h 10 */
  assert.equal(somme(L), 50); for (const p of L.flatMap(x => x.plages)) assert.ok(!(p.debut < '10:00' && p.fin > '09:30') && !(p.debut < '14:10' && p.fin > '14:00'), JSON.stringify(p));
  assert.deepEqual(AU.journee({ jour: '2027-01-05', doc: DOC, pris: [[0, 1440]] }), []);
});

test('seulement le compte du responsable ; rien chez les autres, rien avant le départ, chronomètre compris', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: '' };
  const app = await require('../server/index').createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  const mk = () => { let c = ''; return async (u, method = 'GET', body) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: c }, body: body && JSON.stringify(body) }); if (r.headers.get('set-cookie')) c = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; }; };
  try {
    const chef = mk(), al = mk();
    await chef('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    await chef('/api/admin/actions/equipe', 'POST', { prenom: 'Alice', nomFamille: 'ESSAI', portable: '0611111111', email: 'a@x.test', password: 'essai-essai-123', droits: { admin: true, toutes: true } });
    await al('/api/auth/login', 'POST', { email: 'a@x.test', password: 'essai-essai-123' });
    const U = (await chef('/api/admin/actions/equipe')).j, a = U.find(u => u.email === 'a@x.test').id, c = (await chef('/api/admin/temps')).j.moi;
    for (const u of [a, c]) for (const j of ['2026-12-20', '2027-01-05']) { const k = Date.parse(j + 'T12:00:00Z') - Date.parse('2027-01-05T12:00:00Z'), dec = P => P.map(([x, y, ...z]) => [x + k, y + k, ...z]); await store.set(`_presence/${u}_${j}`, { uid: u, jour: j, plages: dec(DOC.plages), segs: dec(DOC.segs) }); }
    const A = require('../server/temps-auto').creer({ store, email: 'chef@magnolia.test', bornes: require('../server/heures-sup').bornes }), now = Date.parse('2027-01-06T10:00:00Z');
    const tous = async () => (await store.list('heuresSup')).map(d => ({ id: d.id, ...d.data }));
    const L = [...await A.fiches('2026-12-01', '2026-12-30', await tous(), now), ...await A.fiches('2027-01-05', '2027-01-31', await tous(), now)]; assert.equal(somme(L), 90); assert.ok(L.every(x => x.uid === c && x.date === '2027-01-05'));
    await store.set('heuresSup/h1', { uid: c, nom: 'x', date: '2027-01-05', debut: '09:00', fin: '10:00', minutes: 60, taches: ['Formation'] }); assert.equal(somme(await A.fiches('2027-01-05', '2027-01-05', await tous(), now)), 30);
    await store.set('tempsChrono/' + c, { debut: new Date(t('13:30')).toISOString(), fin: new Date(t('14:15')).toISOString() }); assert.equal(somme(await A.fiches('2027-01-05', '2027-01-05', await tous(), now)), 15); await store.delete('tempsChrono/' + c);

    /* à l'écran, aujourd'hui : le responsable a son temps du site, Alice (administratrice) n'a rien et ne voit rien */
    const jour = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    if (jour >= AU.DEPUIS) {
      const maintenant = Date.now(), min = new Date(maintenant).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
      for (const u of [a, c]) await store.set(`_presence/${u}_${jour}`, { uid: u, jour, plages: [[maintenant, maintenant]], segs: [[maintenant, maintenant, 'devis']] });
      if (min < '23:55') {
        const v = (await chef('/api/admin/temps?du=' + jour)).j.liste; assert.equal(v.length, 1); assert.equal(v[0].uid, c); assert.equal(v[0].modifiable, false); assert.equal(v[0].supprimable, false);
        assert.equal((await chef('/api/admin/temps/' + v[0].id, 'PATCH', { observation: 'x' })).status, 404);
      }
      const va = (await al('/api/admin/temps?du=' + jour)).j; assert.equal(va.liste.length, 0); assert.equal(va.reglages.siteAuto, undefined);
      assert.equal((await chef('/api/admin/temps?du=' + jour + '&qui=' + a)).j.liste.length, 0);
      await chef('/api/admin/temps/reglages', 'PUT', { siteAuto: false }); assert.equal((await chef('/api/admin/temps?du=' + jour)).j.liste.length, 0);
    }
  } finally { srv.close(); app.locals.arret?.(); fs.rmSync(dir, { recursive: true, force: true }); }
});
