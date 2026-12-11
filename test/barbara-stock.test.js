'use strict';
/* Barbara lit la gestion du stock (chiffres réels) et répond court. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Barbara : outil stock (quantité, endroit) et consigne de réponses courtes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const vus = [];
  let scenario = null;
  const iaChat = async ({ system, messages, tools }) => { vus.push({ system, messages: JSON.parse(JSON.stringify(messages)), tools }); return scenario(messages); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const a = await call('/api/admin/stocks/articles', { method: 'POST', body: { nom: 'Champagne Brut Essai', categorie: 'alcool', unite: 'bouteille' } });
    assert.equal(a.status, 200, JSON.stringify(a.j));
    const b = await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'entree', lignes: [{ articleId: a.j.id, qte: 24, emplacement: 'Frigo positif 12' }] } });
    assert.equal(b.status, 200, JSON.stringify(b.j));
    let resultat = null, n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'stock', input: { texte: 'champagnes brut' } }] };
      resultat = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: '24 bouteilles, au Frigo positif 12.' }] };
    };
    const r = await call('/api/admin/barbara', { method: 'POST', body: { message: 'Combien de champagne ?', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.ok(vus[0].tools.some(t => t.name === 'stock'));
    assert.equal(resultat.nombre, 1);
    assert.equal(resultat.produits[0].enStock, 24);
    assert.deepEqual(resultat.produits[0].endroits, { 'Frigo positif 12': 24 });
    assert.match(vus[0].system, /SEULEMENT à la question posée/);
  } finally { srv.close(); }
});
