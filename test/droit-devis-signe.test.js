'use strict';
/* Romain et Taylor : droit « Modifier un devis signé », posé une fois, sans toucher aux autres comptes (Jean-Luc, 2026-12-29) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Romain et Taylor peuvent changer un devis signé, les autres commerciaux non', async () => {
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
  try {
    const chef = compte(); await chef('POST', '/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const P = [['Romain', 'GOUJON'], ['Taylor', 'MOKEKOLA'], ['Paul', 'AUTRE']];
    for (const [prenom, nomFamille] of P) { const r = await chef('POST', '/api/admin/actions/equipe', { prenom, nom: nomFamille, nomFamille, email: prenom.toLowerCase() + '@magnolia.test', password: 'mot-de-passe-com', droits: { diffusion: true, stock: true } }); assert.equal(r.status, 200, JSON.stringify(r.j)); }
    const c = (await chef('POST', '/api/admin/clients', { nom: 'Claire EXEMPLE', email: 'claire@example.test' })).j, ids = {};
    for (const [prenom, nom] of P) {
      const id = ids[prenom] = (await chef('POST', '/api/admin/actions/devis-vierge', { clientId: c.id })).j.id, U = '/api/admin/devis/' + id; let d = (await chef('GET', U)).j;
      await chef('PUT', U, { ...d, commercial: { nom: prenom + ' ' + nom }, evenement: { type: 'Mariage', date: '2027-06-12', invites: 60, adresse: '8 rue Velpeau', cp: '92160', ville: 'Antony' }, lignes: [{ designation: 'Buffet', qte: 60, unite: 'personne', puCents: 3000, tva: 10 }] });
      await chef('POST', '/api/admin/actions/envoyer-devis/' + id, { canaux: ['email'] }); d = (await chef('GET', U)).j;
      assert.equal((await compte()('POST', `/api/devis/${d.token}/accepter`, { nom: 'Claire EXEMPLE' })).status, 200);
    }
    const essai = async prenom => { const x = compte(); assert.equal((await x('POST', '/api/auth/login', { email: prenom.toLowerCase() + '@magnolia.test', password: 'mot-de-passe-com' })).status, 200); return x; };
    const changer = (x, prenom) => x('POST', '/api/admin/actions/adresses-devis/' + ids[prenom], { date: '2027-06-19', adresse: '3 allée des Roses', cp: '91300', ville: 'Massy' });
    let x = await essai('Taylor'); assert.equal((await changer(x, 'Taylor')).status, 403, 'avant : refusé');
    await new Promise(r => setTimeout(r, 300)); srv.close();
    const app2 = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
    ({ s: srv, base } = ouvrir(app2));
    for (const p of ['Romain', 'Taylor']) {
      x = await essai(p); const r = await changer(x, p); assert.equal(r.status, 200, p + ' ' + JSON.stringify(r.j));
      const d = (await x('GET', '/api/admin/devis/' + ids[p])).j; assert.equal(d.evenement.date, '2027-06-19'); assert.equal(d.evenement.ville, 'Massy'); assert.equal(d.statut, 'accepte');
      assert.equal((await x('PUT', '/api/admin/devis/' + ids[p], { ...d, lignes: [{ ...d.lignes[0], qte: 70 }] })).status, 200);
      assert.equal((await x('GET', '/api/admin/actions/factures')).status, 403, 'aucun autre droit');
    }
    x = await essai('Paul'); assert.equal((await changer(x, 'Paul')).status, 403);
  } finally { srv.close(); }
});
