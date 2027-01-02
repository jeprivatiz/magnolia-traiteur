'use strict';
/* Opportunités en cours : taux de signature à côté de chaque nom de commercial, pour le propriétaire seulement (Jean-Luc, 2027-01-02). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const js = fs.readFileSync(path.join(__dirname, '../public/admin/admin.js'), 'utf8');

test('taux par commercial : signées sur toutes ses opportunités', () => {
  const src = js.match(/function tauxParCommercial\(L\) \{[\s\S]*?\n {2}\}/)[0];
  const taux = new Function(src + '; return tauxParCommercial;')();
  const l = (com, cat, n) => Array.from({ length: n }, () => ({ com, cat }));
  const m = taux([...l('Alice TEST', 'acc', 1), ...l('Alice TEST', 'ok', 2), ...l('Alice TEST', 'ko', 4), ...l('Alice TEST', 'sent', 5), ...l('', 'ok', 4), ...l('Bob TEST', 'late', 2)]);
  assert.deepEqual(m.get('Alice TEST'), { signees: 3, total: 12, pct: 25 });
  assert.deepEqual(m.get('Bob TEST'), { signees: 0, total: 2, pct: 0 });
  assert.equal(m.size, 2, 'les non attribuées ne comptent pour personne');
});

test('réservé au propriétaire, même un administrateur ne le voit pas', async () => {
  assert.match(js, /\.\.\.\(session\.compteurIa \? \[\[baseTaux\.length/, 'pavé « taux de signature » compris');
  assert.match(js, /const tauxCom = session\.compteurIa \? tauxParCommercial\(/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, h = { 'content-type': 'application/json', 'x-mg': '1' };
  const entrer = async (email, password) => (await fetch(base + '/api/auth/login', { method: 'POST', headers: h, body: JSON.stringify({ email, password }) })).headers.get('set-cookie').split(';')[0];
  const session = async cookie => (await fetch(base + '/api/session', { headers: { cookie } })).json();
  try {
    const chef = await entrer('chef@magnolia.test', 'mot-de-passe-essai');
    await fetch(base + '/api/admin/actions/equipe', { method: 'POST', headers: { ...h, cookie: chef }, body: JSON.stringify({ prenom: 'Anne', nomFamille: 'Admin', email: 'a@magnolia.test', password: 'provisoire-123', droits: { admin: true } }) });
    assert.equal((await session(chef)).compteurIa, true);
    const s = await session(await entrer('a@magnolia.test', 'provisoire-123'));
    assert.equal(s.droits.admin, true); assert.equal(s.compteurIa, undefined);
  } finally { srv.closeAllConnections(); srv.close(); }
});
