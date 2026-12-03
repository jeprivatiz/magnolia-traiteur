'use strict';
/* Assistant vocal de démonstration : réservé (code ou session), l'IA est simulée, le serveur ne garde que des actions sûres. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('assistant vocal : code secret, actions validées, plateau à composer → fiche', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let reponseIa = '{}'; const prompts = [];
  const iaAsk = async p => { prompts.push(p); return reponseIa; };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const call = async (u, { method = 'GET', body, headers = {} } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, j: await r.json().catch(() => null) };
  };
  try {
    /* sans code : refusé, et l'IA n'est pas appelée */
    assert.equal((await call('/api/vocal', { method: 'POST', body: { phrase: 'ajoute 4 Maharani' } })).status, 403);
    assert.equal((await call('/api/vocal', { method: 'POST', body: { phrase: 'ajoute 4 Maharani' }, headers: { 'x-vocal': '0000' } })).status, 403);
    assert.equal(prompts.length, 0);
    assert.equal((await call('/api/vocal/code', { method: 'POST', body: { code: '12' } })).status, 403);
    const code = (await app.locals.store.get('site/reglages')).vocalCode;
    assert.match(code, /^\d{4}$/);
    assert.equal((await call('/api/vocal/code', { method: 'POST', body: { code } })).status, 200);
    /* la page publique ne montre jamais le code */
    const html = await (await fetch(base + '/plateaux-repas')).text();
    assert.ok(html.includes('/js/vocal.js'));
    assert.ok(!html.includes('vocalCode'));

    reponseIa = JSON.stringify({ actions: [{ type: 'filtrer', filtres: ['vege', 'nimporte'] }, { type: 'ajouter', slug: 'plateau-repas-maharani', qte: 4 }, { type: 'ajouter', slug: 'plateau-repas-prestige', qte: 2 }, { type: 'ajouter', slug: 'inconnu', qte: 3 }, { type: 'payer' }, { type: 'panier' }], reponse: '4 plateaux Maharani ajoutés.' });
    const r = await call('/api/vocal', { method: 'POST', body: { phrase: 'ajoute 4 marahani', page: '/plateaux-repas', panier: [] }, headers: { 'x-vocal': code } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.match(prompts[0], /plateau-repas-maharani \| Plateau Maharani/);
    assert.deepEqual(r.j.actions.map(a => a.type), ['filtrer', 'ajouter', 'ouvrir', 'panier']);
    assert.deepEqual(r.j.actions[0].filtres, ['vege']);
    const aj = r.j.actions[1];
    assert.equal(aj.qte, 4); assert.equal(aj.ligne.slug, 'plateau-repas-maharani'); assert.equal(aj.ligne.qte, 4); assert.equal(aj.ligne.prixCents > 0, true);
    assert.equal(r.j.actions[2].href, '/plateaux-repas/plateau-repas-prestige');
    assert.match(r.j.reponse, /se compose sur sa fiche/);
    assert.ok(!JSON.stringify(r.j).includes('coutCents'));

    /* code changé dans Mon entreprise (droit « entreprise ») ; un code invalide est refusé */
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify({ email: 'chef@magnolia.test', password: 'mot-de-passe-essai' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('/api/admin/site', { method: 'PUT', body: { vocalCode: 'abc' }, headers: { cookie } })).status, 400);
    assert.equal((await call('/api/admin/site', { method: 'PUT', body: { vocalCode: '271828' }, headers: { cookie } })).status, 200);
    assert.equal((await call('/api/vocal/code', { method: 'POST', body: { code } })).status, 403);
    assert.equal((await call('/api/vocal/code', { method: 'POST', body: { code: '271828' } })).status, 200);
    /* connecté au back-office : pas besoin de code */
    assert.equal((await call('/api/vocal', { method: 'POST', body: { phrase: 'ouvre le panier' }, headers: { cookie } })).status, 200);
  } finally { srv.close(); }
});
