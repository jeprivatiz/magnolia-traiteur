'use strict';
/* Supprimer / annuler des tâches (demande de Stéphanie, 2026-12-15) : plusieurs d'un coup, pas dans « Faites »,
   chacun les siennes ou celles qu'il a confiées ; Barbara propose une carte, rien n'est supprimé avant le oui. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Supprimer des tâches : en lot, hors « Faites », droits, carte de Barbara', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const brevo = { live: false, sendSms: async () => ({ ok: true }), sendEmail: async () => ({ ok: true }) };
  let scenario = null, sysVu = '';
  const iaChat = async ({ system, messages }) => { sysVu = [].concat(system).map(b => b.text ?? b).join('\n'); return scenario(messages); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, brevo, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  try {
    const chef = session(), steph = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'steph@magnolia.test', prenom: 'Stéphanie', nomFamille: 'DUPRÉ', password: 'mot-de-passe-3-essai' } });
    await steph('/api/auth/login', { method: 'POST', body: { email: 'steph@magnolia.test', password: 'mot-de-passe-3-essai' } });
    const sid = (await chef('/api/admin/taches/equipe')).j.equipe.find(u => u.prenom === 'Stéphanie').id;

    /* 8 tâches sans date « plateaux » créées par erreur + 1 vraie tâche */
    const plateaux = (await steph('/api/admin/taches', { method: 'POST', body: { taches: Array.from({ length: 8 }, (_, i) => ({ titre: 'Plateau ' + (i + 1) })) } })).j.taches;
    assert.equal(plateaux.length, 8);
    await steph('/api/admin/taches', { method: 'POST', body: { titre: 'Rappeler le fleuriste', date: '2026-12-16' } });
    const confiee = (await chef('/api/admin/taches', { method: 'POST', body: { pour: sid, titre: 'Commander les nappes' } })).j.taches[0];
    const aMoi = (await chef('/api/admin/taches', { method: 'POST', body: { titre: 'Tâche du chef' } })).j.taches[0];

    /* Barbara : propose une carte avec les 8, rien n'est supprimé avant le oui */
    let res = null, n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'proposer_taches_supprimer', input: { ids: [...plateaux.map(t => t.id), aMoi.id] } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'J’ai trouvé 8 tâches. Je les supprime ?' }] };
    };
    const r = await steph('/api/admin/barbara', { method: 'POST', body: { message: 'Supprime les 8 tâches sans date sur les plateaux', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.ok(res.ok, JSON.stringify(res));
    const p = r.j.propositions[0];
    assert.equal(p.type, 'taches_effacer');
    assert.equal(p.taches.length, 8, 'la tâche du chef n’est pas proposée à Stéphanie');
    assert.match(res.info, /Introuvables : 1/);
    assert.match(sysVu, /SUPPRIMER \/ ANNULER DES TÂCHES/);
    assert.equal((await steph('/api/admin/taches')).j.taches.length, 10, 'rien supprimé avant le oui');

    /* le oui : suppression en lot ; la tâche du chef est refusée */
    const del = await steph('/api/admin/taches/effacer', { method: 'POST', body: { ids: [...p.taches.map(t => t.id), aMoi.id] } });
    assert.equal(del.status, 200, JSON.stringify(del.j));
    assert.equal(del.j.n, 8); assert.deepEqual(del.j.refusees, [aMoi.id]);
    const reste = (await steph('/api/admin/taches')).j.taches;
    assert.deepEqual(reste.map(t => t.titre).sort(), ['Commander les nappes', 'Rappeler le fleuriste']);
    assert.equal(reste.filter(t => t.fait).length, 0, 'rien dans « Faites »');
    assert.equal((await steph('/api/admin/taches/compte')).j.aFaire, 2);
    assert.equal((await chef('/api/admin/taches')).j.taches.length, 1, 'la tâche du chef est intacte');

    /* le chef peut supprimer une tâche qu'il a confiée ; une 2e fois = 404 */
    assert.equal((await chef('/api/admin/taches/effacer', { method: 'POST', body: { ids: [confiee.id] } })).j.n, 1);
    assert.equal((await chef('/api/admin/taches/effacer', { method: 'POST', body: { ids: [confiee.id] } })).status, 404);
    assert.equal((await steph('/api/admin/taches')).j.taches.length, 1);

    /* nettoyer les tâches faites : mes_taches quoi = faites donne leurs identifiants */
    const f = (await steph('/api/admin/taches', { method: 'POST', body: { titre: 'Déjà faite' } })).j.taches[0];
    await steph('/api/admin/taches/' + f.id + '/fait', { method: 'POST', body: { fait: true } });
    n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'mes_taches', input: { quoi: 'faites' } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Voilà.' }] };
    };
    await steph('/api/admin/barbara', { method: 'POST', body: { message: 'Mes tâches faites', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } });
    assert.deepEqual(res.faites.map(t => t.id), [f.id]);
    assert.equal((await steph('/api/admin/taches/effacer', { method: 'POST', body: { ids: [f.id] } })).j.n, 1);
    assert.equal((await steph('/api/admin/taches')).j.taches.filter(t => t.fait).length, 0);
  } finally { srv.close(); }
});
