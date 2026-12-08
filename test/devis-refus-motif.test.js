'use strict';
/* « Je ne donne pas suite » (2026-12-08) : le client choisit sa raison ; elle arrive dans l'alerte (e-mail + SMS),
   sur le devis, sur la demande (Suivi client, filtre des refusés) et dans l'historique du client. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('refus en ligne avec raison du client : alerte, fiche, historique', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque');
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    await call('/api/admin/site', { method: 'PUT', body: { alertes: { emails: 'jl@example.test', sms: '0600000000' } } });
    const vus = new Set();
    const nouveauDevis = async (email) => {
      const rr = await call('/api/demandes', { method: 'POST', body: { nom: 'Claire Martin', email, tel: '06 12 34 56 78', evenement: 'Anniversaire', date: '2027-06-12', invites: 40, cp: '91140', ville: 'Villebon-sur-Yvette', lignes: [{ slug: p.slug, qte: Math.max(40, p.min || 1) }] } });
      const dem = (await call('/api/admin/demandes')).j.find(x => !vus.has(x.id)); vus.add(dem.id);
      const dv = await call('/api/admin/actions/devis-depuis-demande/' + dem.id, { method: 'POST' });
      const d = (await call('/api/admin/devis/' + dv.j.id)).j;
      assert.equal((await call('/api/admin/actions/envoyer-devis/' + d.id, { method: 'POST', body: { canaux: ['email'] } })).status, 200);
      return { dem, d };
    };
    const { dem, d } = await nouveauDevis('claire@example.test');
    envois.length = 0;
    const r = await call('/api/devis/' + d.token + '/refuser', { method: 'POST', body: { motif: '  j’ai choisi   un autre traiteur ' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const mail = envois.find(e => e.k === 'email' && /refusé/.test(e.subject)), sms = envois.find(e => e.k === 'sms');
    assert.match(mail.html, /Raison donnée par le client : <b>J’ai choisi un autre traiteur<\/b>/);
    assert.match(sms.content, /refusé \(« J’ai choisi un autre traiteur »\)/);
    const dv = (await call('/api/admin/devis/' + d.id)).j;
    assert.equal(dv.statut, 'refuse'); assert.equal(dv.motifRefus, 'J’ai choisi un autre traiteur');
    const dm = (await call('/api/admin/demandes/' + dem.id)).j;
    assert.equal(dm.statut, 'refuse'); assert.equal(dm.motifRefus, 'J’ai choisi un autre traiteur'); assert.equal(dm.motifRefusClient, true);
    assert.equal(dm.historique.at(-1).motif, 'J’ai choisi un autre traiteur');
    const h = (await call('/api/admin/actions/historique-client/' + dem.clientId)).j;
    assert.ok(h.events.some(e => e.type === 'refus' && e.detail === 'Raison : J’ai choisi un autre traiteur'));
    assert.match((await call('/devis/' + d.token)).j, /Merci pour votre réponse/);
    // sans raison (ancien comportement) : accepté, « aucune » dans l'alerte
    const b = await nouveauDevis('paul@example.test');
    envois.length = 0;
    assert.equal((await call('/api/devis/' + b.d.token + '/refuser', { method: 'POST', body: {} })).status, 200);
    assert.match(envois.find(e => e.k === 'email' && /refusé/.test(e.subject)).html, /Raison donnée par le client : <b>aucune<\/b>/);
    assert.equal((await call('/api/admin/demandes/' + b.dem.id)).j.motifRefus, undefined);
  } finally { srv.close(); }
});
