'use strict';
/* La même tâche envoyée à plusieurs personnes d'un coup (Jean-Luc 2026-12-31). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Une tâche envoyée à plusieurs personnes : chacun la sienne, tout vérifié avant l’envoi, Barbara fait une seule carte', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const sms = [], mails = [];
  const brevo = { live: false, sendSms: async o => { sms.push(o); return { ok: true }; }, sendEmail: async o => { mails.push(o); return { ok: true }; } };
  let scenario = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ messages }) => scenario(messages), brevo, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const session = () => { let cookie = ''; return async (u, body) => {
    const r = await fetch('http://127.0.0.1:' + srv.address().port + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, j: await r.json() }; }; };
  try {
    const chef = session(), julie = session(), T = '/api/admin/taches';
    await chef('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    await chef('/api/admin/actions/equipe', { email: 'julie@magnolia.test', prenom: 'Julie', nomFamille: 'MARTIN', portable: '0611223344', password: 'mot-de-passe-3-essai' });
    await chef('/api/admin/actions/equipe', { email: 'leo@magnolia.test', prenom: 'Léo', nomFamille: 'DURAND', password: 'mot-de-passe-4-essai' });
    const st = app.locals.store, eq = (await chef(T + '/equipe')).j.equipe, id = n => eq.find(u => u.nom.startsWith(n)).id;
    const ju = await st.get('_users/' + id('Julie')); await st.set('_users/' + id('Julie'), { ...ju, portable: '0611223344' });
    const moi = (await chef(T)).j.moi;
    mails.length = 0; sms.length = 0;

    /* une personne inconnue, personne, ou pas de titre : rien ne part à personne */
    assert.equal((await chef(T, { titre: 'X', pour: [id('Julie'), 'u_inconnu'] })).status, 404);
    assert.equal((await chef(T, { titre: 'X', pour: [] })).status, 400);
    assert.equal((await chef(T, { titre: ' ', pour: [id('Julie'), moi] })).status, 400);
    assert.equal(mails.length, 0); assert.equal((await chef(T)).j.taches.length, 0);

    /* Julie (deux fois), Léo et moi */
    const r = (await chef(T, { titre: 'Compter les nappes', todo: true, sms: true, pour: [id('Julie'), id('Julie'), id('Léo'), moi] })).j;
    assert.equal(r.n, 3); assert.equal(r.moi, true);
    assert.deepEqual(r.envois.map(x => [x.nom, x.smsEnvoye, x.mailEnvoye]), [['Julie MARTIN', true, true], ['Léo DURAND', false, true]]);
    assert.deepEqual(mails.map(m => m.to), ['julie@magnolia.test', 'leo@magnolia.test']); assert.equal(sms.length, 1);
    assert.match(mails[0].html, /Envoyée aussi à Léo DURAND, /);
    const miennes = (await chef(T)).j.taches; assert.equal(miennes.length, 1); assert.equal(miennes[0].todo, true); assert.ok(!miennes[0].deUid);

    /* chacun coche la sienne */
    await julie('/api/auth/login', { email: 'julie@magnolia.test', password: 'mot-de-passe-3-essai' });
    const lj = (await julie(T)).j.taches; assert.equal(lj.length, 1); assert.equal(lj[0].avec[0], 'Léo DURAND'); assert.ok(!lj[0].todo);
    await julie(T + '/' + lj[0].id + '/fait', { fait: true });
    const cf = (await chef(T + '/confiees')).j.taches;
    assert.deepEqual(cf.map(t => [t.pourNom, t.fait]), [['Léo DURAND', false], ['Julie MARTIN', true]]);

    /* Barbara : « demande à Julie et Léo de… » → une seule carte ; un nom inconnu → pas de carte */
    const demander = async personnes => {
      let n = 0, res;
      scenario = m => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'proposer_tache_equipe', input: { personnes, titre: 'Ranger la réserve' } }] }; res = JSON.parse(m[m.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je l’envoie ?' }] }; };
      const x = await chef('/api/admin/barbara', { message: 'Demande à Julie et Léo de ranger la réserve', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] });
      return { res, p: x.j.propositions || [] };
    };
    const a = await demander(['Julie', 'Léo']);
    assert.ok(a.res.ok, JSON.stringify(a.res)); assert.equal(a.p.length, 1);
    assert.deepEqual(a.p[0].pour, [id('Julie'), id('Léo')]); assert.equal(a.p[0].pourNom, 'Julie MARTIN, Léo DURAND'); assert.deepEqual(a.p[0].sansPortable, ['Léo DURAND']);
    const z = await demander(['Julie', 'Barnabé']);
    assert.match(z.res.erreur, /Barnabé/); assert.equal(z.p.length, 0);
  } finally { srv.close(); }
});
