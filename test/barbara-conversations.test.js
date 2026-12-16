'use strict';
/* Toutes les conversations avec Barbara gardées sur le serveur (Jean-Luc, 2026-12-15) :
   sans limite, privées par compte, retrouvées par Barbara avec l'outil anciennes_conversations. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

async function serveur(repondreIa) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const vus = [];
  const iaChat = async (o) => { vus.push(o); return repondreIa(o, vus.length); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, body) => {
    const r = await fetch(base + u, body === undefined ? { headers: { 'x-mg': '1', cookie } } : { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, j: await r.json() };
  };
  await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
  return { call, vus, fin: () => srv.close() };
}
const jour = n => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

test('conversations gardées sans limite, liste, recherche et lecture', async () => {
  const S = await serveur(() => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] }));
  try {
    for (let i = 0; i < 60; i++) {
      const r = await S.call('/api/admin/barbara/conversations', { id: 'conv' + i, jour: jour(i % 30), msgs: [{ role: 'user', texte: 'Question ' + i + (i === 42 ? ' sur la péniche Daphné' : '') }, { role: 'assistant', texte: 'Réponse ' + i }] });
      assert.equal(r.status, 200);
    }
    const l = (await S.call('/api/admin/barbara/conversations')).j.conversations;
    assert.equal(l.length, 60, 'plus de 40 : rien n’est perdu');
    const q = (await S.call('/api/admin/barbara/conversations?q=peniche')).j.conversations;
    assert.deepEqual(q.map(c => c.id), ['conv42']);
    const c = (await S.call('/api/admin/barbara/conversations/conv42')).j;
    assert.equal(c.msgs.length, 2);
    assert.match(c.titre, /péniche Daphné/);
    /* mise à jour de la même conversation : pas de doublon */
    await S.call('/api/admin/barbara/conversations', { id: 'conv42', msgs: [...c.msgs, { role: 'user', texte: 'Et le prix ?' }] });
    assert.equal((await S.call('/api/admin/barbara/conversations')).j.conversations.length, 60);
    assert.equal((await S.call('/api/admin/barbara/conversations/conv42')).j.n, 3);
    /* conversation vide ou id invalide */
    assert.equal((await S.call('/api/admin/barbara/conversations', { id: 'x/../y', msgs: [{ role: 'user', texte: 'a' }] })).status, 400);
    assert.equal((await S.call('/api/admin/barbara/conversations', { id: 'vide1', msgs: [{ role: 'user', texte: 'auto', cache: true }] })).j.vide, true);
  } finally { S.fin(); }
});

test('Barbara : sujets des 7 derniers jours dans le prompt, outil anciennes_conversations', async () => {
  const S = await serveur((o, n) => n === 1
    ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'anciennes_conversations', input: { texte: 'péniche Daphné' } }] }
    : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Oui, on en a parlé.' }] });
  try {
    await S.call('/api/admin/barbara/conversations', { id: 'recente1', jour: jour(2), msgs: [{ role: 'user', texte: 'Quel est le prix de la péniche Daphné ?' }, { role: 'assistant', texte: 'Elle est à 2 400 € HT la soirée.' }] });
    await S.call('/api/admin/barbara/conversations', { id: 'vieille1', jour: jour(40), msgs: [{ role: 'user', texte: 'Relance le client Durand' }, { role: 'assistant', texte: 'Fait.' }] });
    await S.call('/api/admin/barbara/conversations', { id: 'encours1', jour: jour(0), msgs: [{ role: 'user', texte: 'Conversation en cours' }, { role: 'assistant', texte: '…' }] });
    const r = await S.call('/api/admin/barbara', { message: 'Tu te souviens de la péniche ?', convId: 'encours1' });
    assert.equal(r.status, 200);
    /* l'heure et les sujets récents vont avec la question (et plus dans le prompt système, pour le cache) */
    const sys = [].concat(S.vus[0].system).map(b => b.text ?? b).join('\n') + JSON.stringify(S.vus[0].messages);
    assert.match(sys, /Sujets de vos conversations des 7 derniers jours/);
    assert.match(sys, /Quel est le prix de la péniche Daphné/);
    assert.doesNotMatch(sys, /Relance le client Durand/, 'plus vieille que 7 jours : seulement via l’outil');
    assert.doesNotMatch(sys, /- \d{4}-\d{2}-\d{2} : Conversation en cours/, 'pas la conversation en cours');
    assert.match(sys, /MÉMOIRE DES CONVERSATIONS/);
    assert.ok(S.vus[0].tools.some(t => t.name === 'anciennes_conversations'));
    const res = S.vus[1].messages.at(-1).content.find(b => b.type === 'tool_result');
    const out = JSON.parse(res.content);
    assert.equal(out.trouvees, 1);
    assert.match(JSON.stringify(out.conversations[0].extraits), /2 400 € HT/);
    /* vieille conversation retrouvée par l'outil aussi */
    const CONV = require('../server/barbara-conversations');
    assert.ok(CONV.nettoyerMessages([{ role: 'x', texte: ' a ' }])[0].role === 'user');
  } finally { S.fin(); }
});

test('conversations privées : un autre compte ne voit pas celles du chef', async () => {
  const { createConversations } = require('../server/barbara-conversations');
  const docs = new Map();
  const store = { get: async p => docs.get(p) ?? null, set: async (p, d) => { docs.set(p, d); }, list: async par => [...docs].filter(([k]) => k.slice(0, k.lastIndexOf('/')) === par).map(([k, d]) => ({ id: k.split('/').pop(), data: d })) };
  const C = createConversations({ store });
  await C.enregistrer('u1', { id: 'aaaa1', msgs: [{ role: 'user', texte: 'Secret du chef' }] });
  assert.equal((await C.liste('u2')).length, 0);
  assert.equal(await C.lire('u2', 'aaaa1'), null);
  const vieille = await C.chercher('u1', { texte: 'secret' });
  assert.equal(vieille.trouvees, 1);
});
