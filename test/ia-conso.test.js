'use strict';
/* Compteur des dépenses de l'IA : chaque réponse est comptée (jetons × prix), par usage et par personne ;
   seul le compte de Jean-Luc (ADMIN_EMAIL) le voit, même un autre administrateur ne le voit pas. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CONSO = require('../server/ia-conso');

test('prix : Opus 5.5 = 4 $ lus, 20 $ écrits par million de jetons', () => {
  assert.equal(CONSO.coutUsd('claude-opus-5-5', { input_tokens: 1e6 }), 4);
  assert.equal(CONSO.coutUsd('claude-opus-5-5', { output_tokens: 1e6 }), 20);
  assert.equal(CONSO.coutUsd('claude-opus-5-5', { cache_read_input_tokens: 1e6 }), 0.2);
  assert.equal(CONSO.usageDe('/api/admin/barbara'), 'Barbara');
  assert.equal(CONSO.usageDe('/api/admin/ia/produits'), 'Devis avec l’IA');
});

test('compteur : Barbara comptée au nom de la personne, réservé à Jean-Luc', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const iaChat = async () => ({ stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: { input_tokens: 10000, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, content: [{ type: 'text', text: 'Bonjour Liam, vous allez bien ?' }] });
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => {
    let cookie = '';
    return async (u, { method = 'GET', body } = {}) => {
      const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
      const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
      return { status: r.status, j };
    };
  };
  try {
    const chef = session();
    assert.equal((await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    assert.equal((await chef('/api/session')).j.compteurIa, true);
    const b = await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Combien de demandes ?' } });
    assert.equal(b.status, 200, JSON.stringify(b.j));
    const r = (await chef('/api/admin/ia-conso')).j;
    const auj = r.periodes.aujourdhui;
    assert.equal(auj.total.n, 1);
    assert.equal(auj.total.lu, 10000);
    assert.equal(auj.total.ecrit, 1000);
    assert.ok(Math.abs(auj.total.usd - 0.06) < 1e-9, 'coût = 10 000 × 4 $/M + 1 000 × 20 $/M = 0,06 $');
    assert.ok(auj.parUsage.Barbara, JSON.stringify(auj.parUsage));
    const qui = Object.keys(auj.parPersonne);
    assert.deepEqual(qui, ['Liam Bernard'], 'la personne connectée est reconnue (même après la lecture du corps de la requête)');
    assert.equal(r.periodes.mois.total.n, 1);
    assert.equal(r.taux, CONSO.TAUX_DEFAUT);
    assert.equal((await chef('/api/admin/ia-conso/taux', { method: 'POST', body: { taux: '0,9' } })).j.taux, 0.9);

    /* un autre administrateur ne voit pas le compteur */
    assert.equal((await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'admin2@magnolia.test', prenom: 'Autre', nomFamille: 'ADMIN', role: 'manager', password: 'mot-de-passe-2-essai', droits: { admin: true } } })).status, 200);
    const autre = session();
    const lg = await autre('/api/auth/login', { method: 'POST', body: { email: 'admin2@magnolia.test', password: 'mot-de-passe-2-essai' } });
    assert.equal(lg.status, 200); {
      assert.ok(!(await autre('/api/session')).j.compteurIa);
      assert.equal((await autre('/api/admin/ia-conso')).status, 403);
    }
  } finally { srv.close(); }
});

test('Barbara coupée pour une personne par le propriétaire', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Bonjour.' }] }), noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  try {
    const chef = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'romain@magnolia.test', prenom: 'Romain', nomFamille: 'GOUJON', password: 'mot-de-passe-3-essai' } });
    const romain = session();
    await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'mot-de-passe-3-essai' } });
    assert.equal((await romain('/api/admin/barbara', { method: 'POST', body: { message: 'bonjour' } })).status, 200);
    assert.equal((await romain('/api/admin/barbara-acces')).status, 403, 'seul le propriétaire règle');
    const l = (await chef('/api/admin/barbara-acces')).j;
    const r = l.find(u => u.email === 'romain@magnolia.test');
    assert.equal(r.actif, true);
    await chef('/api/admin/barbara-acces', { method: 'POST', body: { uid: r.id, actif: false } });
    assert.equal((await romain('/api/session')).j.barbara, false);
    assert.equal((await romain('/api/admin/barbara', { method: 'POST', body: { message: 'bonjour' } })).status, 403);
    assert.equal((await chef('/api/admin/barbara', { method: 'POST', body: { message: 'bonjour' } })).status, 200);
    await chef('/api/admin/barbara-acces', { method: 'POST', body: { uid: r.id, actif: true } });
    assert.equal((await romain('/api/admin/barbara', { method: 'POST', body: { message: 'bonjour' } })).status, 200);
  } finally { srv.close(); }
});
