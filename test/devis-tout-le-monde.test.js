'use strict';
/* Stéphanie et Hermine : modifier les devis de tout le monde, signés compris ; les autres comptes ne changent pas (Jean-Luc, 2026-12-30) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Stéphanie et Hermine modifient les devis de tous les commerciaux, signés compris', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), { createApp } = require('../server/index');
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const ouvrir = a => { const s = a.listen(0); return { s, base: 'http://127.0.0.1:' + s.address().port }; };
  let { s: srv, base } = ouvrir(app);
  const compte = () => { let cookie = ''; return async (method, u, body) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  }; };
  const compteChef = async () => { const y = compte(); await y('POST', '/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' }); return (await y('GET', '/api/admin/actions/equipe')).j; };
  try {
    const chef = compte(); await chef('POST', '/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const D = { diffusion: true, stock: true };
    for (const [prenom, nomFamille, droits] of [['Stéphanie', 'DE CAMPOS', { ...D, factures: true }], ['Hermine', 'MIHRANIAN', D], ['Paul', 'AUTRE', D], ['Lucie', 'VENTE', D]]) assert.equal((await chef('POST', '/api/admin/actions/equipe', { prenom, nomFamille, email: prenom.toLowerCase().replace('é', 'e') + '@magnolia.test', password: 'mot-de-passe-com', droits })).status, 200);
    const c = (await chef('POST', '/api/admin/clients', { nom: 'Claire EXEMPLE', email: 'claire@example.test' })).j, U = [];
    for (const signe of [false, true]) {
      const id = (await chef('POST', '/api/admin/actions/devis-vierge', { clientId: c.id })).j.id, u = '/api/admin/devis/' + id; U.push(u); let d = (await chef('GET', u)).j;
      await chef('PUT', u, { ...d, commercial: { nom: 'Lucie VENTE' }, evenement: { type: 'Mariage', date: '2027-06-12', invites: 60, adresse: '8 rue Velpeau', cp: '92160', ville: 'Antony' }, lignes: [{ designation: 'Buffet', qte: 60, unite: 'personne', puCents: 3000, tva: 10 }] });
      if (signe) { await chef('POST', '/api/admin/actions/envoyer-devis/' + id, { canaux: ['email'] }); d = (await chef('GET', u)).j; assert.equal((await compte()('POST', `/api/devis/${d.token}/accepter`, { nom: 'Claire EXEMPLE' })).status, 200); }
    }
    const entrer = async n => { const x = compte(); assert.equal((await x('POST', '/api/auth/login', { email: n + '@magnolia.test', password: 'mot-de-passe-com' })).status, 200); return x; };
    let x = await entrer('hermine'); assert.equal((await x('GET', U[0])).status, 404, 'avant : ne voit pas le devis d’une collègue');
    await new Promise(r => setTimeout(r, 300)); srv.close();
    const app2 = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
    ({ s: srv, base } = ouvrir(app2));
    let q = 60;
    for (const n of ['stephanie', 'hermine']) {
      x = await entrer(n);
      for (const u of U) { q++; const d = (await x('GET', u)).j; const r = await x('PUT', u, { ...d, lignes: [{ ...d.lignes[0], qte: q }] }); assert.equal(r.status, 200, n + ' ' + JSON.stringify(r.j)); assert.equal((await x('GET', u)).j.lignes[0].qte, q); }
      assert.equal((await x('POST', '/api/admin/actions/adresses-devis/' + U[1].split('/').pop(), { ville: 'Massy ' + n })).status, 200);
    }
    const E = (await compteChef()).filter(u => !/chef/.test(u.email)), dr = p => Object.keys(E.find(u => u.nom.startsWith(p)).droits).filter(k => E.find(u => u.nom.startsWith(p)).droits[k]).sort();
    assert.deepEqual(dr('Stéphanie'), ['devisSignes', 'diffusion', 'factures', 'fraisLivraison', 'stock', 'toutes']); assert.deepEqual(dr('Hermine'), ['devisSignes', 'diffusion', 'stock', 'toutes']); assert.deepEqual(dr('Paul'), ['diffusion', 'stock']);
    x = await entrer('paul'); assert.equal((await x('GET', U[0])).status, 404);
  } finally { srv.close(); }
});
